import { Temporal } from 'temporal-polyfill';
import { formatShortDate } from './dates';
import { addCents, subCents, sumCents, type Cents } from './money';

export interface AccountSummaryInput {
  accounts: readonly { type: 'checking' | 'savings' | 'cash'; balanceCents: Cents | null }[];
  holdingsCents: Cents;
  brokerageCashCents: Cents;
  /** Checked-off savings money moves of this month. */
  savingsMovedCents: Cents;
  /** Active cards, with this month's statement or null when none is entered. */
  cards: readonly {
    nickname: string;
    statement: { statementCents: Cents; paidCents: Cents | null } | null;
  }[];
}

export interface AccountSummary {
  checkingCents: Cents;
  savingsCents: Cents;
  /** Null with no cash account: there is no tile for it then. */
  cashCents: Cents | null;
  brokerageCents: Cents;
  holdingsCents: Cents;
  brokerageCashCents: Cents;
  savingsMovedCents: Cents;
  owedCents: Cents;
  statementCount: number;
  missingCards: string[];
  netCents: Cents;
}

/** Spec §6.5: the tiles. Cards with no statement this month are named, not counted. */
export function accountSummary(input: AccountSummaryInput): AccountSummary {
  const total = (type: 'checking' | 'savings' | 'cash') =>
    sumCents(input.accounts.filter((a) => a.type === type).map((a) => a.balanceCents ?? 0));
  const checkingCents = total('checking');
  const savingsCents = total('savings');
  const cashCents = input.accounts.some((a) => a.type === 'cash') ? total('cash') : null;
  const brokerageCents = addCents(input.holdingsCents, input.brokerageCashCents);
  const unpaid = input.cards.flatMap(({ statement }) => {
    if (statement === null) return [];
    const leftCents = subCents(statement.statementCents, statement.paidCents ?? 0);
    return [leftCents > 0 ? leftCents : 0];
  });
  const owedCents = sumCents(unpaid);
  return {
    checkingCents,
    savingsCents,
    cashCents,
    brokerageCents,
    holdingsCents: input.holdingsCents,
    brokerageCashCents: input.brokerageCashCents,
    savingsMovedCents: input.savingsMovedCents,
    owedCents,
    statementCount: unpaid.length,
    missingCards: input.cards.filter((c) => c.statement === null).map((c) => c.nickname),
    netCents: subCents(
      sumCents([checkingCents, savingsCents, cashCents ?? 0, brokerageCents]),
      owedCents,
    ),
  };
}

/** "3 statements · Gas card not entered". */
export function owedNote(statementCount: number, missingCards: readonly string[]): string {
  if (statementCount === 0 && missingCards.length === 0) return 'No cards';
  const entered = `${statementCount} ${statementCount === 1 ? 'statement' : 'statements'}`;
  return missingCards.length === 0
    ? entered
    : `${entered} · ${missingCards.join(', ')} not entered`;
}

/** "Updated Sun, Nov 15 · 3 days ago". */
export function updatedText(date: string | null, today: string): string {
  if (date === null) return 'No balance entered yet.';
  const days = Temporal.PlainDate.from(date).until(today, { largestUnit: 'days' }).days;
  if (days <= 0) return 'Updated today';
  return `Updated ${formatShortDate(date)} · ${days} ${days === 1 ? 'day' : 'days'} ago`;
}
