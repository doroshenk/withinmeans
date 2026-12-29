import {
  formatMoney,
  type Cents,
  type Change,
  type IncomeType,
  type YearReview,
} from '@withinmeans/domain';

export const whole = (cents: Cents) => formatMoney(cents, { whole: true });

/** "↑ $6,290 (+8%)": a difference from the year before. */
export function changeText({ cents, pct }: Change): string {
  if (cents === 0) return 'No change';
  const arrow = cents < 0 ? '↓' : '↑';
  const share = pct === null ? '' : ` (${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%)`;
  return `${arrow} ${whole(Math.abs(cents))}${share}`;
}

/** A bar's size as a percent of the largest; always a little visible when there is any. */
export function barSize(value: number, largest: number): string {
  return value <= 0 || largest <= 0 ? '0%' : `${Math.max(2, Math.round((value * 100) / largest))}%`;
}

export const TYPE_LABELS: Record<IncomeType, string> = {
  options: 'Options premiums',
  weekly: 'Weekly & daily dividends',
  monthly: 'Monthly dividends',
  quarterly: 'Quarterly dividends',
};

/** The line under each of the four totals. */
export function totalNotes({ totals }: YearReview) {
  return {
    moneyIn: `Paychecks & other ${whole(totals.paychecksAndOtherCents)} · moved to checking ${whole(totals.movedCents)}`,
    moneyOut: `About ${whole(totals.monthlyOutCents)} a month`,
    investment:
      totals.movedPct === null
        ? 'None yet'
        : `${totals.movedPct}% went to checking · the rest saved or reinvested`,
    kept: `About ${whole(totals.monthlyKeptCents)} a month`,
  };
}

/** How a balance moved over the year. */
export const moved = (cents: Cents) =>
  cents === 0 ? 'No change' : `${cents < 0 ? '↓' : '↑'} ${whole(Math.abs(cents))}`;

/** Less owed is the good direction, so it points up. */
export function owedChange(lessCents: Cents): string {
  if (lessCents === 0) return 'No change';
  return lessCents < 0 ? `↓ ${whole(-lessCents)} more owed` : `↑ ${whole(lessCents)} less owed`;
}

export const NO_BALANCES = 'Balances entered on the Accounts page show here.';
export const NO_JANUARY = 'Nothing on January 1';
export const NO_DECEMBER_CARDS = 'Not entered for December';
export const COVERED_HELP =
  'Share of recurring bills paid by investment income moved to checking, smallest bill first';
export const KEPT_HELP =
  'Paychecks, other income and investments moved to checking, minus money out';
