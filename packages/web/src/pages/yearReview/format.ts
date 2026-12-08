import { formatMoney, type Cents, type Change } from '@withinmeans/domain';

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
