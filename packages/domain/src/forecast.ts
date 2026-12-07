import type { BillKind } from './billsPage';
import type { Week } from './dates';
import type { IncomeData } from './incomePage';
import type { Cents } from './money';

/** What the checking forecast works from: only what hits the primary checking account. */
export interface ForecastData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  /** The expected checking balance today; null until checking has a balance. */
  balanceCents: Cents | null;
  cushionCents: Cents;
  /** Unpaid bills. `preview` marks one from a month not started yet. */
  bills: {
    name: string;
    dueDate: string;
    amountCents: Cents;
    kind: BillKind;
    autopay: boolean;
    preview?: boolean;
  }[];
  /** Card statements not paid yet. */
  cards: { name: string; dueDate: string; plannedCents: Cents; statementCents: Cents }[];
  /** Paychecks not received yet, and one-time income. */
  deposits: { kind: 'paycheck' | 'income'; name: string; date: string; amountCents: Cents }[];
  /** This week's money for checking that has not been moved. */
  move: { week: Week; date: string; amountCents: Cents } | null;
  /** Cards with no statement this month. */
  missingCards: string[];
}

export interface ForecastRow {
  date: string;
  name: string;
  detail: string;
  /** In is positive, out is negative. */
  amountCents: Cents;
  balanceCents: Cents;
  /** The balance against the highest one shown, 0 to 100. */
  barPct: number;
}

export interface LowPoint {
  cents: Cents;
  date: string;
}

export interface Forecast {
  rows: ForecastRow[];
  startBarPct: number;
  /** Where the cushion sits on the bars, 0 to 100. */
  cushionPct: number;
  /** The balance at the end of this month. */
  endCents: Cents;
  /** The lowest point of the rest of this month. */
  month: LowPoint;
  /** The lowest point of the next 7 days. */
  week: LowPoint;
  /** The lowest point after this month, only when it is under the cushion. */
  later: LowPoint | null;
}

export interface ForecastVerdict {
  tone: 'good' | 'low' | 'short';
  title: string;
  text: string;
}

export function forecastEnd(_today: string): string {
  throw new Error('not implemented');
}

export function nextPayday(_data: ForecastData): string | null {
  throw new Error('not implemented');
}

export function checkingForecast(
  _data: ForecastData,
  _options: { late?: boolean } = {},
): Forecast | null {
  throw new Error('not implemented');
}

export function lowestText(_low: LowPoint, _cushionCents: Cents, _today: string): string {
  throw new Error('not implemented');
}

export function forecastVerdict(_forecast: Forecast, _data: ForecastData): ForecastVerdict {
  throw new Error('not implemented');
}

export function weekForecastLine(_forecast: Forecast, _data: ForecastData): ForecastVerdict {
  throw new Error('not implemented');
}

export function laterText(_low: LowPoint): string {
  throw new Error('not implemented');
}

export function lateLabel(_payday: string): string {
  throw new Error('not implemented');
}

export function forecastNote(_missingCards: readonly string[], _today: string): string {
  throw new Error('not implemented');
}

export function plannedCheckingMove(_income: IncomeData): ForecastData['move'] {
  throw new Error('not implemented');
}
