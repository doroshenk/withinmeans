import { MAX_OPTION_CONTRACTS, parseDollars } from '@withinmeans/domain';

/** A dollar amount above zero, in cents. */
export function positiveCents(text: string): number | undefined {
  const cents = parseDollars(text);
  return cents !== undefined && cents > 0 ? cents : undefined;
}

export function contractCount(text: string): number | undefined {
  const count = Number(text);
  return Number.isInteger(count) && count >= 1 && count <= MAX_OPTION_CONTRACTS ? count : undefined;
}
