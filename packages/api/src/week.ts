import { bankBalances, cardStatements, creditCards, months } from '@withinmeans/db';
import { addMonths, type HouseholdWeek, monthOfDate } from '@withinmeans/domain';
import { cardsToPay, unpaidBills, type Statuses, type Window } from './forecast.js';
import { householdToday } from './householdToday.js';
import { incomePage } from './incomePage.js';
import type { MemberContext } from './invitePartner.js';
import { pagePaychecks } from './paychecks.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export type WeekView = Omit<HouseholdWeek, 'forecast'> & { today: string };

/** Paychecks not received, in every month up to next month that isn't closed. */
async function waitingPaychecks(
  ctx: Ctx,
  statuses: Statuses,
  window: Window,
  today: string,
): Promise<HouseholdWeek['paychecks']> {
  const [, next] = window;
  const open = [...statuses].flatMap(([ym, status]) =>
    status === 'open' && ym <= next ? [ym] : [],
  );
  const unstarted = window.filter((ym) => !statuses.has(ym));
  const rows = await Promise.all(
    [...open, ...unstarted].map((ym) => pagePaychecks(ctx, ym, statuses.has(ym), today)),
  );
  return (
    rows
      .flat()
      // A month not started has no record of what landed, so only what is ahead is listed.
      .filter((p) => p.receivedCents === null && (p.id !== null || p.expectedDate >= today))
      .map((p) => ({
        id: p.id,
        name: p.scheduleName,
        expectedDate: p.expectedDate,
        expectedCents: p.expectedCents,
      }))
  );
}

/**
 * Spec §5.13: what This week works from. The page works the list out, with the domain's
 * `dueSoon`. Only reads: a month not started is previewed, never opened.
 */
export async function weekPage(ctx: Ctx): Promise<WeekView> {
  const today = await householdToday(ctx);
  const ym = monthOfDate(today);
  const window: Window = [ym, addMonths(ym, 1)];
  // Card statements keep to calendar months.
  const cardYm = today.slice(0, 7);
  const lastYm = addMonths(cardYm, -1);
  const statuses: Statuses = new Map(
    (await months.list(ctx.db, ctx.household)).map((m) => [m.ym, m.status]),
  );
  const [bills, paychecks, payments, cards, statements, income, accounts] = await Promise.all([
    unpaidBills(ctx, statuses, window, today),
    waitingPaychecks(ctx, statuses, window, today),
    cardsToPay(ctx, today, window),
    creditCards.list(ctx.db, ctx.household),
    cardStatements.listForMonths(ctx.db, ctx.household, [lastYm, cardYm]),
    incomePage(ctx, ym),
    bankBalances.read(ctx.db, ctx.household, today),
  ]);
  return {
    today,
    // A month not started has no record of what was paid, so only what is ahead is listed.
    bills: bills
      .filter((b) => b.preview !== true || b.dueDate >= today)
      .map(({ id, name, dueDate, amountCents, kind, autopay }) => ({
        id,
        name,
        dueDate,
        amountCents,
        kind,
        autopay,
      })),
    cardPayments: payments.cards,
    closedYms: [...statuses].flatMap(([month, status]) => (status === 'closed' ? [month] : [])),
    cards: cards.map((card) => ({
      cardId: card.id,
      name: card.nickname,
      statementDay: card.statement_day ?? null,
      enteredYms: statements.filter((s) => s.card_id === card.id).map((s) => s.ym),
    })),
    openLastMonth: statuses.get(lastYm) === 'open' ? lastYm : null,
    paychecks,
    income,
    balances: accounts.map(({ name, type, balanceDate }) => ({ name, type, balanceDate })),
  };
}
