import type { DividendItem } from './dividends';
import type { IncomeData } from './incomePage';
import type { IncomeType } from './investmentIncome';
import type { Cents } from './money';
import type { OptionTradeItem } from './options';
import type { Bucket, SplitSettingItem } from './splits';

/** A day of the phone's Monday–Friday grid. */
export interface LogDay {
  /** "YYYY-MM-DD" */
  date: string;
  /** "Mon" */
  weekday: string;
  /** "Mon 16" */
  label: string;
  /** What is logged for the day; null when nothing is. */
  amountCents: Cents | null;
  /** Not arrived yet, so nothing can be logged on it. */
  future: boolean;
}

export interface SplitPreview {
  /** "How it splits · Weekly & daily split" */
  title: string;
  rows: { bucket: Bucket; label: string; amountCents: Cents }[];
}

export function logWeekStart(_data: Pick<IncomeData, 'ym' | 'today'>): string {
  throw new Error('not implemented');
}

export function logWeek(
  _payments: readonly Pick<DividendItem, 'ticker' | 'date' | 'amountCents'>[],
  _ticker: string,
  _weekOf: string,
  _today: string,
): { days: LogDay[]; soFarCents: Cents } {
  throw new Error('not implemented');
}

export function defaultLogDay(_weekOf: string, _today: string): string {
  throw new Error('not implemented');
}

export function sameAsChoices(
  _days: readonly LogDay[],
  _chosen: string,
): { weekday: string; amountCents: Cents }[] {
  throw new Error('not implemented');
}

export function recentOptionTickers(_trades: readonly OptionTradeItem[]): string[] {
  throw new Error('not implemented');
}

export function logSplitPreview(_entry: {
  settings: readonly SplitSettingItem[];
  /** "YYYY-MM-DD"; its month decides the split. */
  date: string;
  incomeType: IncomeType;
  amountCents: Cents;
}): SplitPreview | undefined {
  throw new Error('not implemented');
}
