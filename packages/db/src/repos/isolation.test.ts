import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Forbidden, NotFound, type HouseholdContext } from '../context.js';
import type { Database } from '../db.js';
import { clearAll, seedHousehold, snapshotHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { accounts } from './accounts.js';
import { balanceSnapshots } from './balanceSnapshots.js';
import { bankBalances } from './bankBalances.js';
import { bills } from './bills.js';
import { carryIns } from './carryIns.js';
import { brokerage } from './brokerage.js';
import { cardStatements } from './cardStatements.js';
import { categories } from './categories.js';
import { creditCards } from './creditCards.js';
import { dividendPayments } from './dividendPayments.js';
import { holdings } from './holdings.js';
import { householdExport } from './householdExport.js';
import { invites } from './invites.js';
import { memberships } from './memberships.js';
import { moneyMoves } from './moneyMoves.js';
import { months } from './months.js';
import { optionTrades } from './optionTrades.js';
import { openMonth } from './openMonth.js';
import { startMonth } from './startMonth.js';
import { otherIncome } from './otherIncome.js';
import { paychecks } from './paychecks.js';
import { paySchedules } from './paySchedules.js';
import { recurringBills } from './recurringBills.js';
import { setupProgress } from './setupProgress.js';
import { shareTrades } from './shareTrades.js';
import { splitSettings } from './splitSettings.js';

/**
 * The isolation suite (P1-01). Every function of every new repository is listed here once:
 *  - reads: household A's context aimed at B's ids must return none of B's data, and A's own data
 *    must still come back (so the check cannot pass on an empty result);
 *  - writes: A's context aimed at B's ids must leave B's rows byte-for-byte unchanged (and reject
 *    with NotFound when the call names a B id); with A's own ids the call must work, and with the
 *    `view` role it must throw Forbidden and change nothing.
 * A test at the bottom fails when a repository function is missing from this table.
 */
interface Case {
  name: string;
  write: boolean;
  /** A write that names an id from `t`: aimed at B's id it must reject with NotFound. */
  namesId?: boolean;
  /** Text proving the result holds `t`'s data (defaults to `<label>-secret`). */
  marker?: (t: Seeded) => string;
  /** Puts `t`'s data (as its owner) in the state a write needs, before it is looked at. */
  prepare?: (db: Database, t: Seeded) => Promise<unknown>;
  run(db: Database, ctx: HouseholdContext, t: Seeded): Promise<unknown>;
}

const evenSplit = {
  savings: 25,
  checking: 25,
  reinvest_weekly: 25,
  reinvest_monthly: 25,
  reinvest_quarterly: 0,
};
const newSplits = {
  options: evenSplit,
  weekly: evenSplit,
  monthly: evenSplit,
  quarterly: evenSplit,
};

/** The fixtures give each household one split row; moving money needs all three. */
const withSplits = (db: Database, t: Seeded) =>
  splitSettings.saveFrom(db, t.ctx(), { effectiveYm: t.ym, splits: newSplits });

const checkedAt = new Date('2026-11-18T12:00:00Z');

const newInvite = () => ({
  name: 'Pat',
  email: 'pat@example.test',
  role: 'full' as const,
  note: '',
  token: `tok-${randomUUID()}`,
  expiresAt: new Date('2026-12-01T00:00:00Z'),
});

const markSeededReceived = (db: TestDb['db'], t: Seeded) =>
  paychecks.markReceived(db, t.ctx(), t.paycheckId, {
    receivedCents: 199_000,
    receivedDate: '2026-11-18',
  });

const markSeededCardPaid = (db: TestDb['db'], t: Seeded) =>
  cardStatements.markPaid(db, t.ctx(), t.cardId, t.ym, 80_000, new Date('2026-11-18T12:00:00Z'));

/** The seeded month, closed once: still closed, or unlocked again. */
const setMonth = async (db: Database, s: Seeded, status: 'open' | 'closed'): Promise<void> => {
  await db
    .updateTable('months')
    .set({ status, closed_at: new Date('2026-12-01T12:00:00Z') })
    .where('household_id', '=', s.householdId)
    .where('ym', '=', s.ym)
    .execute();
};

const cases: Case[] = [
  {
    name: 'holdings.list',
    write: false,
    marker: (t) => t.holdingTicker,
    run: (db, ctx) => holdings.list(db, ctx),
  },
  {
    name: 'holdings.add',
    write: true,
    run: (db, ctx) =>
      holdings.add(db, ctx, {
        ticker: 'NEWB',
        payFrequency: 'weekly',
        sharesMicro: 1_000_000,
        priceCents: 100,
        today: '2026-11-18',
      }),
  },
  {
    name: 'holdings.update',
    write: true,
    namesId: true,
    run: (db, ctx, t) => holdings.update(db, ctx, t.holdingId, { priceCents: 999 }, '2026-11-18'),
  },
  {
    name: 'holdings.remove',
    write: true,
    namesId: true,
    run: (db, ctx, t) => holdings.remove(db, ctx, t.holdingId),
  },
  {
    name: 'shareTrades.list',
    write: false,
    marker: (t) => t.holdingTicker,
    run: (db, ctx) => shareTrades.list(db, ctx),
  },
  {
    name: 'shareTrades.record',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      shareTrades.record(db, ctx, {
        ticker: t.holdingTicker,
        side: 'buy',
        date: '2026-11-18',
        sharesMicro: 1_000_000,
        priceCents: 500,
        today: '2026-11-18',
      }),
  },
  {
    name: 'optionTrades.list',
    write: false,
    marker: (t) => t.holdingTicker,
    run: (db, ctx) => optionTrades.list(db, ctx),
  },
  {
    name: 'optionTrades.create',
    write: true,
    run: (db, ctx) =>
      optionTrades.create(db, ctx, {
        ticker: 'AMD',
        kind: 'put',
        strikeCents: 22_000,
        expiration: '2026-11-21',
        contracts: 1,
        openDate: '2026-11-18',
        premiumCents: 100,
      }),
  },
  {
    name: 'optionTrades.expire',
    write: true,
    namesId: true,
    run: (db, ctx, t) => optionTrades.expire(db, ctx, t.optionTradeId, '2026-11-18'),
  },
  {
    name: 'optionTrades.close',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      optionTrades.close(db, ctx, t.optionTradeId, { date: `${t.ym}-11`, costCents: 100 }),
  },
  {
    name: 'optionTrades.roll',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      optionTrades.roll(db, ctx, t.optionTradeId, {
        date: `${t.ym}-11`,
        costCents: 100,
        strikeCents: 21_000,
        expiration: `${t.ym}-25`,
        contracts: 1,
        premiumCents: 200,
      }),
  },
  {
    name: 'optionTrades.assign',
    write: true,
    namesId: true,
    run: (db, ctx, t) => optionTrades.assign(db, ctx, t.optionTradeId, { date: `${t.ym}-11` }),
  },
  {
    name: 'optionTrades.remove',
    write: true,
    namesId: true,
    run: (db, ctx, t) => optionTrades.remove(db, ctx, t.optionTradeId),
  },
  {
    name: 'dividendPayments.list',
    write: false,
    marker: (t) => t.holdingTicker,
    run: (db, ctx) => dividendPayments.list(db, ctx),
  },
  {
    name: 'dividendPayments.add',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      dividendPayments.add(db, ctx, {
        ticker: t.holdingTicker,
        date: '2026-11-18',
        amountCents: 100,
        today: '2026-11-18',
      }),
  },
  {
    name: 'dividendPayments.saveWeek',
    write: true,
    namesId: true,
    // Only daily payers have a week grid.
    prepare: (db, t) =>
      db
        .updateTable('holdings')
        .set({ pay_frequency: 'daily' })
        .where('id', '=', t.holdingId)
        .execute(),
    run: (db, ctx, t) =>
      dividendPayments.saveWeek(db, ctx, {
        ticker: t.holdingTicker,
        weekOf: t.dividendWeekOf,
        amounts: [100, null, null, null, null],
        today: '2026-11-18',
      }),
  },
  {
    name: 'dividendPayments.remove',
    write: true,
    namesId: true,
    run: (db, ctx, t) => dividendPayments.remove(db, ctx, t.dividendId),
  },
  {
    name: 'splitSettings.list',
    write: false,
    marker: (t) => t.ym,
    run: (db, ctx) => splitSettings.list(db, ctx),
  },
  {
    name: 'splitSettings.saveFrom',
    write: true,
    run: (db, ctx) =>
      splitSettings.saveFrom(db, ctx, { effectiveYm: '2026-12', splits: newSplits }),
  },
  {
    name: 'splitSettings.saveStarting',
    write: true,
    // Only a household with no splits yet takes starting ones. The caller is always A; B keeps its
    // own when it is the one aimed at.
    prepare: (db) =>
      db.deleteFrom('split_settings').where('household_id', '=', A.householdId).execute(),
    run: (db, ctx) =>
      splitSettings.saveStarting(db, ctx, { effectiveYm: '2026-12', splits: newSplits }),
  },
  {
    name: 'brokerage.get',
    write: false,
    // The seeded buy is the household's only cash movement, so its cost is its cash.
    marker: (t) => String(t.tradeTotalCents),
    run: (db, ctx) => brokerage.get(db, ctx),
  },
  {
    name: 'brokerage.setCash',
    write: true,
    run: (db, ctx) => brokerage.setCash(db, ctx, 5_000, '2026-11-18'),
  },
  { name: 'creditCards.list', write: false, run: (db, ctx) => creditCards.list(db, ctx) },
  {
    name: 'creditCards.create',
    write: true,
    run: (db, ctx) =>
      creditCards.create(db, ctx, { nickname: 'Gas', dueDay: 27, usualPlan: 'varies' }),
  },
  {
    name: 'creditCards.setStatementDay',
    write: true,
    namesId: true,
    run: (db, ctx, t) => creditCards.setStatementDay(db, ctx, t.cardId, 20),
  },
  {
    name: 'creditCards.remove',
    write: true,
    namesId: true,
    run: (db, ctx, t) => creditCards.remove(db, ctx, t.cardId, new Date('2026-11-18T12:00:00Z')),
  },
  {
    name: 'cardStatements.listForMonths',
    write: false,
    marker: (t) => t.statementId,
    run: (db, ctx, t) => cardStatements.listForMonths(db, ctx, [t.ym]),
  },
  {
    name: 'cardStatements.save',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      cardStatements.save(
        db,
        ctx,
        {
          cardId: t.cardId,
          ym: t.ym,
          statementCents: 90_000,
          minimumCents: 3_000,
          plannedPaymentCents: 90_000,
        },
        new Date('2026-11-18T12:00:00Z'),
      ),
  },
  {
    name: 'cardStatements.markPaid',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      cardStatements.markPaid(db, ctx, t.cardId, t.ym, 100, new Date('2026-11-18T12:00:00Z')),
  },
  {
    name: 'cardStatements.unmarkPaid',
    write: true,
    namesId: true,
    // Only a paid statement changes.
    prepare: markSeededCardPaid,
    run: (db, ctx, t) => cardStatements.unmarkPaid(db, ctx, t.cardId, t.ym),
  },

  { name: 'memberships.list', write: false, run: (db, ctx) => memberships.list(db, ctx) },

  { name: 'invites.listPending', write: false, run: (db, ctx) => invites.listPending(db, ctx) },
  { name: 'invites.create', write: true, run: (db, ctx) => invites.create(db, ctx, newInvite()) },
  {
    name: 'invites.reissue',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      invites.reissue(db, ctx, t.inviteId, {
        token: `tok-${randomUUID()}`,
        expiresAt: new Date('2026-12-02T00:00:00Z'),
      }),
  },
  {
    name: 'invites.revoke',
    write: true,
    namesId: true,
    run: (db, ctx, t) => invites.revoke(db, ctx, t.inviteId),
  },

  {
    name: 'months.list',
    write: false,
    marker: (t) => t.ym,
    run: (db, ctx) => months.list(db, ctx),
  },
  {
    name: 'months.get',
    write: false,
    marker: (t) => t.ym,
    run: (db, ctx, t) => months.get(db, ctx, t.ym),
  },
  {
    name: 'months.insert',
    write: true,
    run: (db, ctx) => months.insert(db, ctx, '2026-12', new Date('2026-12-01T12:00:00Z')),
  },
  {
    name: 'months.openMonth',
    write: true,
    run: (db, ctx) => openMonth(db, ctx, '2026-12', new Date('2026-12-01T12:00:00Z')),
  },
  {
    name: 'months.unlock',
    write: true,
    namesId: true,
    prepare: async (db, s) => setMonth(db, s, 'closed'),
    run: (db, ctx, t) => months.unlock(db, ctx, t.ym),
  },
  {
    name: 'months.lock',
    write: true,
    namesId: true,
    prepare: async (db, s) => setMonth(db, s, 'open'),
    run: (db, ctx, t) => months.lock(db, ctx, t.ym, new Date('2026-12-01T12:00:00Z')),
  },
  {
    name: 'months.startMonth',
    write: true,
    // The bill it is told to drop is the one named.
    namesId: true,
    run: (db, ctx, t) =>
      startMonth(db, ctx, {
        from: '2026-11',
        bills: [{ id: t.billId, choice: 'drop' }],
        paychecks: [],
        today: '2026-11-30',
        at: new Date('2026-11-30T12:00:00Z'),
      }),
  },

  {
    name: 'bills.listForMonth',
    write: false,
    run: (db, ctx, t) => bills.listForMonth(db, ctx, t.ym),
  },
  {
    name: 'bills.create',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      bills.create(db, ctx, {
        name: 'Tires',
        amountCents: 6_000,
        dueDate: '2026-11-24',
        categoryId: t.categoryId,
        paid: false,
      }),
  },
  {
    name: 'bills.update',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      bills.update(db, ctx, t.billId, {
        name: 'Renamed',
        amountCents: 51_000,
        dueDate: `${t.ym}-02`,
        categoryId: t.categoryId,
      }),
  },
  {
    name: 'bills.setPaid',
    write: true,
    namesId: true,
    run: (db, ctx, t) => bills.setPaid(db, ctx, t.billId, true, new Date('2026-11-18T12:00:00Z')),
  },
  {
    name: 'bills.remove',
    write: true,
    namesId: true,
    run: (db, ctx, t) => bills.remove(db, ctx, t.billId),
  },

  { name: 'categories.list', write: false, run: (db, ctx) => categories.list(db, ctx) },
  {
    name: 'categories.create',
    write: true,
    run: (db, ctx) => categories.create(db, ctx, { name: 'Fun', colorIndex: 2 }),
  },
  {
    name: 'categories.rename',
    write: true,
    namesId: true,
    run: (db, ctx, t) => categories.rename(db, ctx, t.categoryId, 'Renamed'),
  },
  {
    name: 'categories.setColor',
    write: true,
    namesId: true,
    run: (db, ctx, t) => categories.setColor(db, ctx, t.categoryId, 5),
  },
  {
    name: 'categories.reorder',
    write: true,
    namesId: true,
    run: (db, ctx, t) => categories.reorder(db, ctx, [t.categoryId]),
  },
  {
    name: 'categories.listWithUsage',
    write: false,
    run: (db, ctx) => categories.listWithUsage(db, ctx),
  },
  {
    name: 'categories.seedDefaults',
    write: true,
    run: async (db, ctx) => {
      // It only seeds an empty household, so empty this one first (not for the view role: that
      // call must change nothing, so the repo's own role check has to be what stops it).
      if (ctx.role !== 'view') {
        await db.deleteFrom('categories').where('household_id', '=', ctx.householdId).execute();
      }
      return categories.seedDefaults(db, ctx, ['Housing']);
    },
  },
  {
    name: 'categories.remove',
    write: true,
    namesId: true,
    run: async (db, ctx, t) => {
      // Needs a second category to move bills to, since the last one cannot be deleted.
      await categories.create(db, ctx, { name: 'Spare', colorIndex: 4 });
      return categories.remove(db, ctx, t.categoryId);
    },
  },
  {
    name: 'categories.archive',
    write: true,
    namesId: true,
    run: (db, ctx, t) => categories.archive(db, ctx, t.categoryId),
  },

  { name: 'accounts.list', write: false, run: (db, ctx) => accounts.list(db, ctx) },
  {
    name: 'accounts.create',
    write: true,
    run: (db, ctx) => accounts.create(db, ctx, { name: 'Savings', type: 'savings' }),
  },
  {
    name: 'accounts.listWithBalance',
    write: false,
    run: (db, ctx) => accounts.listWithBalance(db, ctx),
  },
  {
    name: 'accounts.createWithBalance',
    write: true,
    run: (db, ctx) =>
      accounts.createWithBalance(db, ctx, {
        name: 'Joint',
        type: 'checking',
        balanceCents: 5_000,
        date: '2026-11-18',
      }),
  },
  {
    name: 'accounts.rename',
    write: true,
    namesId: true,
    run: (db, ctx, t) => accounts.rename(db, ctx, t.accountId, 'Renamed'),
  },
  {
    name: 'accounts.setPrimaryChecking',
    write: true,
    namesId: true,
    run: (db, ctx, t) => accounts.setPrimaryChecking(db, ctx, t.accountId),
  },
  {
    name: 'accounts.archive',
    write: true,
    namesId: true,
    run: (db, ctx, t) => accounts.archive(db, ctx, t.accountId),
  },

  {
    name: 'bankBalances.read',
    write: false,
    run: (db, ctx) => bankBalances.read(db, ctx, '2026-11-18'),
  },
  {
    name: 'bankBalances.update',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      bankBalances.update(db, ctx, {
        accountId: t.accountId,
        date: '2026-11-18',
        today: '2026-11-18',
        balanceCents: 1_000,
      }),
  },
  {
    name: 'balanceSnapshots.listForAccount',
    write: false,
    run: (db, ctx, t) => balanceSnapshots.listForAccount(db, ctx, t.accountId),
  },
  {
    name: 'balanceSnapshots.latest',
    write: false,
    run: (db, ctx, t) => balanceSnapshots.latest(db, ctx, t.accountId),
  },
  {
    name: 'balanceSnapshots.add',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      balanceSnapshots.add(db, ctx, {
        accountId: t.accountId,
        date: '2026-11-18',
        balanceCents: 1_000,
        note: '',
      }),
  },

  { name: 'recurringBills.list', write: false, run: (db, ctx) => recurringBills.list(db, ctx) },
  {
    name: 'recurringBills.create',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      recurringBills.create(db, ctx, {
        name: 'Phone',
        estimateCents: 6_000,
        dueDay: 5,
        categoryId: t.categoryId,
        autopay: true,
        accountId: t.accountId,
        startYm: '2026-11',
      }),
  },
  {
    name: 'recurringBills.update',
    write: true,
    namesId: true,
    run: (db, ctx, t) => recurringBills.update(db, ctx, t.recurringBillId, { name: 'Renamed' }),
  },
  {
    name: 'recurringBills.end',
    write: true,
    namesId: true,
    run: (db, ctx, t) => recurringBills.end(db, ctx, t.recurringBillId, '2027-01'),
  },
  {
    name: 'recurringBills.stop',
    write: true,
    namesId: true,
    run: (db, ctx, t) => recurringBills.stop(db, ctx, t.recurringBillId, '2026-11'),
  },
  {
    name: 'recurringBills.restart',
    write: true,
    namesId: true,
    // Only an ended bill changes.
    prepare: (db, t) => recurringBills.end(db, t.ctx(), t.recurringBillId, t.ym),
    run: (db, ctx, t) => recurringBills.restart(db, ctx, t.recurringBillId, '2026-11'),
  },
  {
    name: 'categories.usedIds',
    write: false,
    marker: (t) => t.categoryId,
    run: (db, ctx) => categories.usedIds(db, ctx),
  },
  {
    name: 'recurringBills.remove',
    write: true,
    namesId: true,
    run: (db, ctx, t) => recurringBills.remove(db, ctx, t.recurringBillId, '2026-11'),
  },

  { name: 'paySchedules.list', write: false, run: (db, ctx) => paySchedules.list(db, ctx) },
  {
    name: 'paySchedules.create',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      paySchedules.create(db, ctx, {
        name: 'Side job',
        frequency: 'weekly',
        anchorDate: '2026-11-06',
        usualCents: 10_000,
        accountId: t.accountId,
      }),
  },
  {
    name: 'paySchedules.update',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      paySchedules.update(
        db,
        ctx,
        t.payScheduleId,
        {
          name: 'Renamed',
          frequency: 'monthly',
          anchorDate: '2026-11-25',
          usualCents: 210_000,
          accountId: t.accountId,
        },
        '2026-11-18',
      ),
  },
  {
    name: 'paySchedules.remove',
    write: true,
    namesId: true,
    run: (db, ctx, t) => paySchedules.remove(db, ctx, t.stoppedScheduleId, '2026-09-30'),
  },
  {
    name: 'paySchedules.stop',
    write: true,
    namesId: true,
    run: (db, ctx, t) => paySchedules.stop(db, ctx, t.payScheduleId, '2026-09-30'),
  },
  {
    name: 'paySchedules.restart',
    write: true,
    namesId: true,
    run: (db, ctx, t) => paySchedules.restart(db, ctx, t.stoppedScheduleId, '2026-11-18'),
  },

  {
    name: 'paychecks.listForMonth',
    write: false,
    marker: (t) => t.paycheckId,
    run: (db, ctx, t) => paychecks.listForMonth(db, ctx, t.ym),
  },
  {
    name: 'paychecks.listReceived',
    write: false,
    marker: (t) => t.paycheckId,
    // Only a received paycheck is listed.
    run: async (db, ctx, t) => {
      await markSeededReceived(db, t);
      return paychecks.listReceived(db, ctx, t.payScheduleId, 6);
    },
  },
  {
    name: 'paychecks.unmarkReceived',
    write: true,
    namesId: true,
    // Only a received paycheck changes.
    prepare: markSeededReceived,
    run: (db, ctx, t) => paychecks.unmarkReceived(db, ctx, t.paycheckId, '2026-11-18'),
  },
  {
    name: 'paychecks.markReceived',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      paychecks.markReceived(db, ctx, t.paycheckId, {
        receivedCents: 201_000,
        receivedDate: '2026-11-18',
      }),
  },

  {
    name: 'otherIncome.listForMonth',
    write: false,
    run: (db, ctx, t) => otherIncome.listForMonth(db, ctx, t.ym),
  },
  {
    name: 'otherIncome.listRecent',
    write: false,
    run: (db, ctx) => otherIncome.listRecent(db, ctx),
  },
  {
    name: 'otherIncome.create',
    write: true,
    namesId: true,
    run: (db, ctx, t) =>
      otherIncome.create(db, ctx, {
        date: '2026-11-12',
        source: 'Gift',
        type: 'gift',
        amountCents: 2_500,
        accountId: t.accountId,
      }),
  },
  {
    name: 'otherIncome.remove',
    write: true,
    namesId: true,
    run: (db, ctx, t) => otherIncome.remove(db, ctx, t.otherIncomeId),
  },

  {
    name: 'setupProgress.list',
    write: false,
    marker: (t) => `"step":${t.setupStep}`,
    run: (db, ctx) => setupProgress.list(db, ctx),
  },
  {
    name: 'setupProgress.save',
    write: true,
    run: (db, ctx) => setupProgress.save(db, ctx, 4, 'done'),
  },

  { name: 'moneyMoves.list', write: false, run: (db, ctx) => moneyMoves.list(db, ctx) },
  {
    name: 'moneyMoves.checkOff',
    write: true,
    // The month is named, and B's is not one of A's.
    namesId: true,
    prepare: withSplits,
    run: (db, ctx, t) =>
      moneyMoves.checkOff(db, ctx, { ym: t.ym, week: 2, bucket: 'checking', at: checkedAt }),
  },
  {
    name: 'moneyMoves.applySuggestion',
    write: true,
    namesId: true,
    prepare: withSplits,
    run: (db, ctx, t) =>
      moneyMoves.applySuggestion(db, ctx, {
        ym: t.ym,
        week: 2,
        bucket: 'reinvest_weekly',
        at: checkedAt,
      }),
  },
  {
    name: 'moneyMoves.uncheck',
    write: true,
    namesId: true,
    run: (db, ctx, t) => moneyMoves.uncheck(db, ctx, { ym: t.ym, week: 1, bucket: 'savings' }),
  },
  {
    name: 'carryIns.list',
    write: false,
    marker: (t) => t.ym,
    run: (db, ctx, t) => carryIns.list(db, ctx, t.ym),
  },

  { name: 'householdExport.read', write: false, run: (db, ctx) => householdExport.read(db, ctx) },
];

/**
 * `signUp.createHousehold` is deliberately not in this table: it runs before any household
 * exists, takes no HouseholdContext and only inserts brand-new rows (see repos/signUp.ts).
 * Nor is `signUp.removeUnconfirmed` (H-01): it acts on a login, by email, that could never reach
 * household data, and is tested in repos/signUp.test.ts.
 */

/**
 * Not scoped to one household: `invites.findByToken` is looked up by a secret token (tests in
 * core.test.ts); `householdExport.listContexts` is the nightly job's list of every household
 * (tests in householdExport.test.ts).
 */
const NOT_HOUSEHOLD_SCOPED = ['invites.findByToken', 'householdExport.listContexts'];

let t: TestDb;
let A: Seeded;
let B: Seeded;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
  B = await seedHousehold(t.db, 'B');
});

const marker = (c: Case, s: Seeded) => c.marker?.(s) ?? `${s.label}-secret`;
/** JSON.stringify(undefined) is undefined; an empty result should read as text. */
const show = (value: unknown): string => JSON.stringify(value) ?? 'none';
const reads = cases.filter((c) => !c.write);
const writes = cases.filter((c) => c.write);

describe('P1-01 isolation: reads', () => {
  it.each(reads.map((c) => [c.name, c] as const))(
    '%s: A sees A data and never B data',
    async (_name, c) => {
      expect(show(await c.run(t.db, A.ctx(), A))).toContain(marker(c, A));
      expect(show(await c.run(t.db, A.ctx(), B))).not.toContain(marker(c, B));
    },
  );
  it.each(reads.map((c) => [c.name, c] as const))(
    '%s: a view-only member can read',
    async (_name, c) => {
      expect(show(await c.run(t.db, A.ctx('view'), A))).toContain(marker(c, A));
    },
  );
});

describe('P1-01 isolation: writes', () => {
  it.each(writes.map((c) => [c.name, c] as const))(
    "%s: works on A's own data",
    async (_name, c) => {
      await c.prepare?.(t.db, A);
      const before = await snapshotHousehold(t.db, A);
      await c.run(t.db, A.ctx(), A);
      expect(await snapshotHousehold(t.db, A)).not.toEqual(before);
    },
  );
  it.each(writes.map((c) => [c.name, c] as const))(
    "%s: A cannot change B's data",
    async (_name, c) => {
      await c.prepare?.(t.db, B);
      const before = await snapshotHousehold(t.db, B);
      const attempt = c.run(t.db, A.ctx(), B);
      if (c.namesId === true) await expect(attempt).rejects.toBeInstanceOf(NotFound);
      else await attempt;
      expect(await snapshotHousehold(t.db, B)).toEqual(before);
    },
  );
  it.each(writes.map((c) => [c.name, c] as const))(
    '%s: the view role is rejected and nothing changes',
    async (_name, c) => {
      await c.prepare?.(t.db, A);
      const before = await snapshotHousehold(t.db, A);
      await expect(c.run(t.db, A.ctx('view'), A)).rejects.toBeInstanceOf(Forbidden);
      expect(await snapshotHousehold(t.db, A)).toEqual(before);
    },
  );
});

describe('P1-01 isolation: coverage of the table', () => {
  it('lists every function of every new repository', () => {
    const repos = {
      memberships,
      invites,
      months: { ...months, openMonth, startMonth },
      bills,
      creditCards,
      cardStatements,
      categories,
      accounts,
      balanceSnapshots,
      bankBalances,
      recurringBills,
      paySchedules,
      paychecks,
      otherIncome,
      setupProgress,
      householdExport,
      holdings,
      shareTrades,
      brokerage,
      optionTrades,
      dividendPayments,
      splitSettings,
      moneyMoves,
      carryIns,
    };
    const everyFunction = Object.entries(repos).flatMap(([repo, fns]) =>
      Object.keys(fns).map((fn) => `${repo}.${fn}`),
    );
    const covered = [...cases.map((c) => c.name), ...NOT_HOUSEHOLD_SCOPED];
    expect(everyFunction.filter((f) => !covered.includes(f))).toEqual([]);
    expect(covered.filter((f) => !everyFunction.includes(f))).toEqual([]);
  });
});
