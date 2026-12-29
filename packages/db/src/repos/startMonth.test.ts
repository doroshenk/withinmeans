import { randomUUID } from 'node:crypto';
import { PostgresQueryCompiler, type KyselyPlugin } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, Forbidden, NotFound } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { carryIns } from './carryIns.js';
import { months } from './months.js';
import { openMonth } from './openMonth.js';
import { paychecks } from './paychecks.js';
import { paySchedules } from './paySchedules.js';
import { startMonth } from './startMonth.js';

let t: TestDb;
let A: Seeded;
let B: Seeded;

/** Monday Nov 30, 2026: the day "Start December" appears. */
const TODAY = '2026-11-30';
const AT = new Date('2026-11-30T12:00:00Z');

const ids = { water: '', tires: '', paid: '', lawn: '', payday: '', schedule: '' };

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});

/** A's November: open, bills and a paycheck not marked, $100.00 of dividends and a carry-in. */
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
  B = await seedHousehold(t.db, 'B');
  for (const table of [
    'bills',
    'paychecks',
    'pay_schedules',
    'recurring_bills',
    'months',
    'carry_ins',
    'money_moves',
    'split_settings',
    'dividend_payments',
    'option_trades',
  ] as const) {
    await t.db.deleteFrom(table).where('household_id', '=', A.householdId).execute();
  }
  const h = A.householdId;
  const recurringId = randomUUID();
  const scheduleId = randomUUID();
  ids.schedule = scheduleId;
  await t.db
    .insertInto('recurring_bills')
    .values({
      id: recurringId,
      household_id: h,
      name: 'Water & sewer',
      estimate_cents: 6_800,
      due_day: 18,
      category_id: A.categoryId,
      account_id: null,
      start_ym: '2026-11',
      end_ym: null,
    })
    .execute();
  await t.db
    .insertInto('pay_schedules')
    .values({
      id: scheduleId,
      household_id: h,
      name: 'Main job',
      frequency: 'biweekly',
      anchor_date: '2026-11-06',
      semimonthly_day_1: null,
      semimonthly_day_2: null,
      usual_cents: 322_500,
      account_id: null,
      ended_on: null,
    })
    .execute();
  await openMonth(t.db, A.ctx(), '2026-11', new Date('2026-11-01T12:00:00Z'));

  Object.assign(ids, { water: (await billsOf('2026-11'))[0]?.id });
  ids.tires = await addBill('Tire rotation', 6_000, '2026-11-24');
  ids.paid = await addBill('Registration', 9_200, '2026-11-16', true);
  ids.lawn = await addBill('Lawn supplies', 4_500, '2026-11-21');
  const checks = await paychecksIn('2026-11-01', '2026-11-29');
  ids.payday = checks.find((p) => p.expected_date === '2026-11-20')?.id ?? '';
  await t.db
    .updateTable('paychecks')
    .set({ received_cents: 327_218, received_date: '2026-11-06' })
    .where('household_id', '=', h)
    .where('expected_date', '=', '2026-11-06')
    .execute();

  await t.db
    .insertInto('split_settings')
    .values(
      (['options', 'weekly', 'monthly'] as const).map((income_type) => ({
        household_id: h,
        effective_ym: '2026-01',
        income_type,
        savings_pct: 25,
        checking_pct: 25,
        reinvest_weekly_pct: 25,
        reinvest_monthly_pct: 25,
      })),
    )
    .execute();
  await t.db
    .insertInto('dividend_payments')
    .values({
      household_id: h,
      date: '2026-11-17',
      ticker: 'YMAX',
      amount_cents: 10_000,
      income_type: 'weekly',
    })
    .execute();
  await t.db
    .insertInto('carry_ins')
    .values({ household_id: h, ym: '2026-11', bucket: 'checking', amount_cents: 1_240 })
    .execute();
  await t.db
    .insertInto('money_moves')
    .values({
      household_id: h,
      ym: '2026-11',
      week: 3,
      bucket: 'savings',
      moved_cents: 2_000,
      done_at: AT,
    })
    .execute();
});

async function addBill(name: string, cents: number, date: string, paid = false) {
  const id = randomUUID();
  await t.db
    .insertInto('bills')
    .values({
      id,
      household_id: A.householdId,
      ym: '2026-11',
      recurring_bill_id: null,
      name,
      category_id: A.categoryId,
      due_date: date,
      estimate_cents: cents,
      actual_cents: paid ? cents : null,
      paid_at: paid ? AT : null,
      kind: 'one_time',
    })
    .execute();
  return id;
}

const billsOf = (ym: string, s: Seeded = A) =>
  t.db
    .selectFrom('bills')
    .selectAll()
    .where('household_id', '=', s.householdId)
    .where('ym', '=', ym)
    .orderBy('due_date')
    .orderBy('name')
    .execute();

const paychecksIn = (from: string, to: string) =>
  t.db
    .selectFrom('paychecks')
    .selectAll()
    .where('household_id', '=', A.householdId)
    .where('expected_date', '>=', from)
    .where('expected_date', '<=', to)
    .orderBy('expected_date')
    .execute();

const statuses = async (s: Seeded = A) =>
  (await months.list(t.db, s.ctx())).map((m) => `${m.ym} ${m.status}`);

const carried = async (ym: string) =>
  Object.fromEntries(
    (await carryIns.list(t.db, A.ctx(), ym)).map((c) => [c.bucket, c.amount_cents]),
  );

const start = (choices: Partial<Parameters<typeof startMonth>[2]> = {}, ctx = A.ctx()) =>
  startMonth(t.db, ctx, {
    from: '2026-11',
    bills: [],
    paychecks: [],
    today: TODAY,
    at: AT,
    ...choices,
  });

/** What carries out of November's last week: $25.00 new per bucket, less $20.00 of savings. */
const CARRY_OUT = {
  savings: 500,
  checking: 3_740,
  reinvest_weekly: 2_500,
  reinvest_monthly: 2_500,
  reinvest_quarterly: 0, // F-04: no quarterly income, and no splits send money there
};

describe('P4-06 startMonth', () => {
  it('T24: Start December closes November and opens December with carry-ins, bills and paychecks', async () => {
    await expect(start()).resolves.toEqual({ from: '2026-11', to: '2026-12' });

    expect(await statuses()).toEqual(['2026-11 closed', '2026-12 open']);
    expect((await months.get(t.db, A.ctx(), '2026-11'))?.closed_at).toEqual(AT);
    expect(await carried('2026-12')).toEqual(CARRY_OUT);
    expect((await billsOf('2026-12')).map((b) => [b.name, b.kind, b.due_date])).toContainEqual([
      'Water & sewer',
      'recurring',
      '2026-12-18',
    ]);
    const dates = (await paychecksIn('2026-12-01', '2026-12-27')).map((p) => p.expected_date);
    expect(dates).toEqual(['2026-12-04', '2026-12-18']);
  });

  it('moves every unpaid bill and unmarked paycheck that has no choice', async () => {
    await start();

    expect((await billsOf('2026-11')).map((b) => b.name)).toEqual(['Registration']);
    const moved = (await billsOf('2026-12')).filter((b) => b.due_date === '2026-12-01');
    expect(moved.map((b) => [b.name, b.estimate_cents, b.kind, b.recurring_bill_id])).toEqual([
      ['Lawn supplies', 4_500, 'one_time', null],
      ['Tire rotation', 6_000, 'one_time', null],
      ['Water & sewer', 6_800, 'one_time', null],
    ]);
    expect(
      (await paychecksIn('2026-11-30', '2026-11-30')).map((p) => [p.id, p.received_cents]),
    ).toEqual([[ids.payday, null]]);
  });

  it('applies mark paid, move and drop in the same transaction', async () => {
    await start({
      bills: [
        { id: ids.water, choice: 'paid' },
        { id: ids.tires, choice: 'move' },
        { id: ids.lawn, choice: 'drop' },
      ],
      paychecks: [
        {
          id: ids.payday,
          choice: 'received',
          receivedCents: 324_860,
          receivedDate: '2026-11-20',
        },
      ],
    });

    const november = await billsOf('2026-11');
    expect(november.map((b) => [b.name, b.actual_cents, b.paid_at !== null])).toEqual([
      ['Registration', 9_200, true],
      ['Water & sewer', 6_800, true],
    ]);
    expect((await billsOf('2026-12')).map((b) => b.name)).toEqual([
      'Tire rotation',
      'Water & sewer',
    ]);
    const payday = (await paychecksIn('2026-11-20', '2026-11-20'))[0];
    expect(payday).toMatchObject({ received_cents: 324_860, received_date: '2026-11-20' });
  });

  it('drops a paycheck that did not happen', async () => {
    await start({ paychecks: [{ id: ids.payday, choice: 'drop' }] });

    expect(await paychecksIn('2026-11-20', '2026-11-30')).toEqual([]);
  });

  it('changes nothing when a later step fails', async () => {
    await openMonth(t.db, A.ctx(), '2026-12', AT);
    const before = await billsOf('2026-11');

    await expect(
      start({ bills: [{ id: ids.lawn, choice: 'drop' }], at: new Date('nope') }),
    ).rejects.toThrow();

    expect(await billsOf('2026-11')).toEqual(before);
    expect(await statuses()).toEqual(['2026-11 open', '2026-12 open']);
  });

  it('wraps up November when December was already opened, without doubling its bills', async () => {
    await openMonth(t.db, A.ctx(), '2026-12', AT);

    await start({ bills: [{ id: ids.water, choice: 'paid' }] });

    expect(await statuses()).toEqual(['2026-11 closed', '2026-12 open']);
    expect(await carried('2026-12')).toEqual(CARRY_OUT);
    expect((await billsOf('2026-12')).filter((b) => b.kind === 'recurring')).toHaveLength(1);
  });

  it.each([
    ['a bill that is already paid', () => ({ bills: [{ id: ids.paid, choice: 'drop' as const }] })],
    ['a bill of another household', () => ({ bills: [{ id: B.billId, choice: 'drop' as const }] })],
    [
      'a paycheck of another household',
      () => ({ paychecks: [{ id: B.paycheckId, choice: 'drop' as const }] }),
    ],
  ])('refuses a choice for %s and changes nothing', async (_what, choices) => {
    await expect(start(choices())).rejects.toBeInstanceOf(NotFound);

    expect(await statuses()).toEqual(['2026-11 open']);
    expect(await billsOf('2026-11')).toHaveLength(4);
    expect(await billsOf('2026-10', B)).toHaveLength(1);
  });

  it('refuses before the new month has begun', async () => {
    await expect(start({ today: '2026-11-29' })).rejects.toBeInstanceOf(Conflict);
    expect(await statuses()).toEqual(['2026-11 open']);
  });

  it('a second Start of the same month (two tabs) is a Conflict', async () => {
    await start();

    await expect(start()).rejects.toBeInstanceOf(Conflict);
    expect(await billsOf('2026-12')).toHaveLength(4);
  });

  it('rejects the view role', async () => {
    await expect(start({}, A.ctx('view'))).rejects.toBeInstanceOf(Forbidden);
    expect(await statuses()).toEqual(['2026-11 open']);
  });

  it('openMonth writes the carry-ins from the month before it', async () => {
    await openMonth(t.db, A.ctx(), '2026-12', AT);

    expect(await carried('2026-12')).toEqual(CARRY_OUT);
  });
});

describe('P4-06 review findings', () => {
  const job = { name: 'Main job', frequency: 'biweekly' as const, usualCents: 330_000 };
  const around = async () =>
    (await paychecksIn('2026-11-30', '2026-12-27')).map((p) => p.expected_date);

  it('locks rows only by their key, which is all Aurora DSQL allows', async () => {
    const seen: string[] = [];
    const spy: KyselyPlugin = {
      transformQuery: ({ node, queryId }) => {
        seen.push(new PostgresQueryCompiler().compileQuery(node, queryId).sql);
        return node;
      },
      transformResult: ({ result }) => Promise.resolve(result),
    };

    await startMonth(t.db.withPlugin(spy), A.ctx(), {
      from: '2026-11',
      bills: [],
      paychecks: [],
      today: TODAY,
      at: AT,
    });

    const locks = seen.filter((sql) => sql.endsWith('for update'));
    const byKey = (sql: string) => {
      const where = sql.split(' where ')[1] ?? '';
      return (
        !/ in |[<>]| is /.test(where) &&
        (/"id" = /.test(where) || /"household_id" = \$\d+ and "ym" = /.test(where))
      );
    };
    expect(locks.length).toBeGreaterThan(0);
    expect(locks.filter((sql) => !byKey(sql))).toEqual([]);
  });

  it('keeps a moved paycheck when its schedule is edited the same day', async () => {
    await start();

    await paySchedules.update(
      t.db,
      A.ctx(),
      ids.schedule,
      { ...job, anchorDate: '2026-11-06' },
      TODAY,
    );

    expect(await around()).toEqual(['2026-11-30', '2026-12-04', '2026-12-18']);
  });

  it('keeps moved paychecks when the schedule is stopped, even after "Undo" received', async () => {
    await t.db
      .updateTable('paychecks')
      .set({ received_cents: null, received_date: null })
      .where('household_id', '=', A.householdId)
      .execute();
    await start();

    await paySchedules.stop(t.db, A.ctx(), ids.schedule, TODAY);
    const later = (await paychecksIn('2026-12-01', '2026-12-01'))[0]?.id ?? '';
    await paychecks.markReceived(t.db, A.ctx(), later, {
      receivedCents: 100,
      receivedDate: '2026-12-01',
    });
    await paychecks.unmarkReceived(t.db, A.ctx(), later, TODAY);

    expect(await around()).toEqual(['2026-11-30', '2026-12-01']);
  });

  it('a moved paycheck marked received does not pay for a new month’s payday', async () => {
    await start();
    await paychecks.markReceived(t.db, A.ctx(), ids.payday, {
      receivedCents: 322_500,
      receivedDate: '2026-11-30',
    });

    await paySchedules.update(
      t.db,
      A.ctx(),
      ids.schedule,
      { ...job, anchorDate: '2026-11-05' },
      TODAY,
    );

    expect(await around()).toEqual(['2026-11-30', '2026-12-03', '2026-12-17']);
  });

  it('does not move a bill that came to $0, which has nothing owed', async () => {
    await t.db.updateTable('bills').set({ actual_cents: 0 }).where('id', '=', ids.water).execute();

    await start();

    const november = await billsOf('2026-11');
    expect(november.find((b) => b.id === ids.water)?.paid_at).toEqual(AT);
    expect((await billsOf('2026-12')).map((b) => b.due_date)).toEqual([
      '2026-12-01',
      '2026-12-01',
      '2026-12-18',
    ]);
  });
});
