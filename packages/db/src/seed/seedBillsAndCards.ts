/**
 * November's one-time bills, what has been paid and the credit cards, from design/Bills.png: with
 * them money out is $5,639.57 (T8). The $285 bill's name, the minimum payments and October's
 * statements being paid in full are made up.
 */
import type { UsualPlan } from '@withinmeans/domain';
import type { HouseholdContext } from '../context.js';
import type { Database } from '../db.js';
import { bills } from '../repos/bills.js';
import { cardStatements } from '../repos/cardStatements.js';
import { creditCards } from '../repos/creditCards.js';

/** [name, cents, due date, category, paid] */
const ONE_TIME: readonly (readonly [string, number, string, string, boolean])[] = [
  ['Gutter cleaning', 28_500, '2026-11-09', 'Home', true],
  ['Car registration', 9_200, '2026-11-16', 'Auto', true],
  ['Tire rotation', 6_000, '2026-11-24', 'Auto', false],
];

/** Every bill due up to this day is paid. */
const PAID_THROUGH = '2026-11-14';

interface Statement {
  statementCents: number;
  minimumCents: number;
  plannedPaymentCents: number;
}

const inFull = (statementCents: number): Statement => ({
  statementCents,
  minimumCents: 3_500,
  plannedPaymentCents: statementCents,
});

const CARDS: readonly {
  nickname: string;
  dueDay: number;
  usualPlan: UsualPlan;
  october: number;
  november?: Statement;
}[] = [
  {
    nickname: 'Cash-back card',
    dueDay: 22,
    usualPlan: 'full',
    october: 110_255,
    november: inFull(128_417),
  },
  {
    nickname: 'Travel card',
    dueDay: 26,
    usualPlan: 'full',
    october: 104_010,
    november: inFull(96_840),
  },
  {
    // The design has it due Dec 2; a November statement's payment is dated in November.
    nickname: 'Store card',
    dueDay: 30,
    usualPlan: 'varies',
    october: 21_200,
    november: { statementCents: 38_743, minimumCents: 3_500, plannedPaymentCents: 20_000 },
  },
  // November's balance is not entered yet.
  { nickname: 'Gas card', dueDay: 27, usualPlan: 'full', october: 9_820 },
];

/** Needs November 2026 to be open, with its recurring bills. */
export async function addBillsAndCards(
  db: Database,
  ctx: HouseholdContext,
  ym: string,
  categoryIds: ReadonlyMap<string, string>,
  now: Date,
): Promise<void> {
  for (const [name, amountCents, dueDate, category, paid] of ONE_TIME) {
    const categoryId = categoryIds.get(category);
    if (categoryId === undefined) throw new Error(`No category "${category}"`);
    await bills.create(db, ctx, { name, amountCents, dueDate, categoryId, paid }, now);
  }
  for (const bill of await bills.listForMonth(db, ctx, ym)) {
    if (bill.due_date <= PAID_THROUGH && bill.paid_at === null) {
      await bills.setPaid(db, ctx, bill.id, true, now);
    }
  }

  for (const { october, november, ...card } of CARDS) {
    const { id: cardId } = await creditCards.create(db, ctx, card);
    await cardStatements.save(
      db,
      ctx,
      { cardId, ym: '2026-10', ...inFull(october), alreadyPaid: true },
      now,
    );
    if (november !== undefined)
      await cardStatements.save(db, ctx, { cardId, ym, ...november }, now);
  }
}
