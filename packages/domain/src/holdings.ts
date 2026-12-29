import { Temporal } from 'temporal-polyfill';
import { z } from 'zod';
import { parseDollars } from './accounts';
import { addCents, formatMoney, permilleOf, subCents, sumCents, type Cents } from './money';
import { TICKER_MAX_LENGTH, tooLongMessage } from './textLimits';

export const HOLDING_PAY_FREQUENCIES = ['daily', 'weekly', 'monthly', 'quarterly', 'none'] as const;
export type HoldingPayFrequency = (typeof HOLDING_PAY_FREQUENCIES)[number];
export const HOLDING_PAY_LABELS: Record<HoldingPayFrequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  none: 'None',
};

/** Shares are kept in millionths of a share (spec §4: 6 decimal places), so they stay exact. */
const MICRO = 1_000_000;
/** 1,000,000 shares: far more than a household holds, and values stay exact. */
export const MAX_SHARES_MICRO = 1_000_000 * MICRO;
/** $1,000,000 a share. */
export const MAX_SHARE_PRICE_CENTS = 100_000_000;
/** $100,000,000 of brokerage cash. */
export const MAX_BROKERAGE_CASH_CENTS = 10_000_000_000;

export interface HoldingItem {
  id: string;
  ticker: string;
  payFrequency: HoldingPayFrequency;
  sharesMicro: number;
  priceCents: Cents;
  /** "YYYY-MM-DD"; null until a price is entered. */
  priceUpdatedOn: string | null;
}

export interface BrokerageRow extends HoldingItem {
  valueCents: Cents;
  /** Its share of the holdings, in tenths of a percent (238 is 23.8%). */
  shareTenths: number;
}

export interface BrokerageSummary {
  rows: BrokerageRow[];
  holdingsCents: Cents;
  cashCents: Cents;
  totalCents: Cents;
}

export interface TradePreviewInput {
  ticker: string;
  side: 'buy' | 'sell';
  sharesMicro: number;
  priceCents: Cents;
  ownedMicro: number;
  cashCents: Cents;
}

export interface TradePreview {
  totalCents: Cents;
  cashAfterCents: Cents;
  sharesAfterMicro: number;
  /** A buy that costs more than the brokerage cash: allowed, but said. */
  warning: string | null;
  error: string | null;
}

export interface TradeDraft {
  ticker: string;
  sharesText: string;
  priceText: string;
  date: string;
}

export interface QuotedPrice {
  priceCents: Cents;
  /** "YYYY-MM-DD" */
  asOf: string;
}

/** Spec §11: prices are typed in now; a feed can be plugged in behind this later. */
export interface PriceSource {
  prices(tickers: readonly string[]): Promise<ReadonlyMap<string, QuotedPrice>>;
}

const TICKER_MESSAGE = 'Enter a ticker of 1 to 6 letters.';
const SHARES_MESSAGE = 'Enter the number of shares (up to 6 decimals).';

/** Spec §3 step 7: 1 to 6 letters, stored upper case. */
export function normalizeTicker(text: string): string | undefined {
  const trimmed = text.trim();
  return /^[A-Za-z]{1,6}$/.test(trimmed) ? trimmed.toUpperCase() : undefined;
}

export function tickerError(text: string): string | undefined {
  return normalizeTicker(text) === undefined ? TICKER_MESSAGE : undefined;
}

/** "144.665", "1,250.5" → millionths of a share; undefined unless a number of up to 6 decimals. */
export function parseShares(text: string): number | undefined {
  const match = /^(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d{1,6}))?$/.exec(text.trim());
  if (match === null) return undefined;
  const [, whole, fraction] = match;
  if (whole === undefined && fraction === undefined) return undefined;
  const wholeShares = Number.parseInt((whole ?? '0').replaceAll(',', ''), 10);
  const micro = wholeShares * MICRO + Number.parseInt((fraction ?? '0').padEnd(6, '0'), 10);
  // Past the limit the float may be inexact, but it is refused either way.
  return micro <= MAX_SHARES_MICRO ? micro : undefined;
}

/** Millionths → the text of a share count: 144665000 → "144.665", 160000000 → "160". */
export function sharesText(micro: number): string {
  const whole = Math.floor(micro / MICRO);
  const fraction = String(micro % MICRO)
    .padStart(6, '0')
    .replace(/0+$/, '');
  return fraction === '' ? String(whole) : `${whole}.${fraction}`;
}

/** Spec §5.8: shares × price in cents, halves rounded up. BigInt keeps the product exact. */
export function shareValueCents(micro: number, price: Cents): Cents {
  if (!Number.isSafeInteger(micro)) {
    throw new RangeError('shares must be a whole number of millionths');
  }
  if (!Number.isSafeInteger(price)) throw new RangeError('price must be a whole number of cents');
  const half = BigInt(MICRO / 2);
  return Number((BigInt(micro) * BigInt(price) + half) / BigInt(MICRO));
}

const PAY_ORDER: Record<HoldingPayFrequency, number> = {
  daily: 0,
  weekly: 1,
  monthly: 2,
  quarterly: 3,
  none: 4,
};

/** Spec §5.8: brokerage value = Σ shares × price + brokerage cash, listed as the design does. */
export function brokerageSummary(
  holdings: readonly HoldingItem[],
  cashCents: Cents,
): BrokerageSummary {
  const valued = holdings.map((h) => ({
    ...h,
    valueCents: shareValueCents(h.sharesMicro, h.priceCents),
  }));
  const holdingsCents = sumCents(valued.map((h) => h.valueCents));
  const rows = valued
    .map((h) => ({
      ...h,
      shareTenths: holdingsCents > 0 ? permilleOf(h.valueCents, holdingsCents) : 0,
    }))
    .sort(
      (a, b) =>
        PAY_ORDER[a.payFrequency] - PAY_ORDER[b.payFrequency] || a.ticker.localeCompare(b.ticker),
    );
  return { rows, holdingsCents, cashCents, totalCents: addCents(holdingsCents, cashCents) };
}

/** 238 → "23.8%". */
export function shareTenthsText(tenths: number): string {
  return `${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

/**
 * Spec §5.8: the last cash snapshot, plus reinvest moves, less buys and plus sells since it. A
 * trade is since it when it is dated a later day, or the same day but saved after the cash was
 * entered (`recordedAt`, an ISO time): the cash already holds what was traded before it. A move
 * has a week rather than a day, so it is since the cash when it was saved after it. With no
 * snapshot the cash starts at $0 and everything counts.
 */
export function brokerageCashCents(input: {
  snapshot: { balanceCents: Cents; date: string; recordedAt: string } | null;
  trades: readonly {
    date: string;
    side: 'buy' | 'sell';
    totalCents: Cents;
    recordedAt: string;
  }[];
  /** Money moves checked off into the two reinvest buckets. */
  reinvestMoves?: readonly { movedCents: Cents; recordedAt: string }[];
}): Cents {
  const { snapshot, trades, reinvestMoves = [] } = input;
  const movedInCents = sumCents(
    reinvestMoves
      .filter((move) => snapshot === null || move.recordedAt > snapshot.recordedAt)
      .map((move) => move.movedCents),
  );
  return trades
    .filter(
      (trade) =>
        snapshot === null ||
        trade.date > snapshot.date ||
        (trade.date === snapshot.date && trade.recordedAt > snapshot.recordedAt),
    )
    .reduce(
      (cash, trade) =>
        trade.side === 'buy' ? subCents(cash, trade.totalCents) : addCents(cash, trade.totalCents),
      addCents(snapshot?.balanceCents ?? 0, movedInCents),
    );
}

/** What a buy or sell would do, for the form to show before it is saved. */
export function tradePreview(input: TradePreviewInput): TradePreview {
  const { ticker, side, sharesMicro, priceCents, ownedMicro, cashCents } = input;
  const totalCents = shareValueCents(sharesMicro, priceCents);
  const buying = side === 'buy';
  const cashAfterCents = buying ? subCents(cashCents, totalCents) : addCents(cashCents, totalCents);
  const sharesAfterMicro = buying ? ownedMicro + sharesMicro : ownedMicro - sharesMicro;
  let error: string | null = null;
  if (sharesMicro <= 0) error = 'Enter the number of shares.';
  else if (priceCents <= 0) error = 'Enter the price per share.';
  else if (!buying && sharesMicro > ownedMicro) {
    error = `You only own ${sharesText(ownedMicro)} shares of ${ticker}.`;
  }
  const warning =
    buying && totalCents > cashCents
      ? `This buy costs ${formatMoney(subCents(totalCents, cashCents))} more than the ${formatMoney(cashCents)} cash in brokerage.`
      : null;
  return { totalCents, cashAfterCents, sharesAfterMicro, warning, error };
}

/** "Cost $31.20 · brokerage cash $154.45 → $123.25 · CONY 260 → 264 shares". */
export function tradePreviewText(input: TradePreviewInput, preview: TradePreview): string {
  const what = input.side === 'buy' ? 'Cost' : 'Proceeds';
  return [
    `${what} ${formatMoney(preview.totalCents)}`,
    `brokerage cash ${formatMoney(input.cashCents)} → ${formatMoney(preview.cashAfterCents)}`,
    `${input.ticker} ${sharesText(input.ownedMicro)} → ${sharesText(preview.sharesAfterMicro)} shares`,
  ].join(' · ');
}

/** What is wrong with the buy/sell form, if anything. */
export function tradeDraftError(draft: TradeDraft): string | undefined {
  if (draft.ticker === '') return 'Pick a ticker.';
  const shares = parseShares(draft.sharesText);
  if (shares === undefined) return SHARES_MESSAGE;
  if (shares === 0) return 'Enter the number of shares.';
  const price = parseDollars(draft.priceText);
  if (price === undefined || price <= 0) return 'Enter the price per share.';
  if (price > MAX_SHARE_PRICE_CENTS) return 'Enter a price of $1,000,000 or less.';
  if (!z.iso.date().safeParse(draft.date).success) return 'Pick the date of the trade.';
  return undefined;
}

/** The prices the household has typed in: what the holdings hold. */
export function manualPriceSource(holdings: readonly HoldingItem[]): PriceSource {
  return {
    prices(tickers) {
      const found = new Map<string, QuotedPrice>();
      for (const ticker of tickers) {
        const holding = holdings.find((h) => h.ticker === ticker);
        if (holding !== undefined && holding.priceUpdatedOn !== null) {
          found.set(ticker, { priceCents: holding.priceCents, asOf: holding.priceUpdatedOn });
        }
      }
      return Promise.resolve(found);
    },
  };
}

/** "Updated 3 days ago", from the date a price was last typed in. */
export function priceUpdatedText(updatedOn: string | null, today: string): string {
  if (updatedOn === null) return 'Price not entered';
  const days = Temporal.PlainDate.from(today).since(Temporal.PlainDate.from(updatedOn), {
    largestUnit: 'days',
  }).days;
  if (days <= 0) return 'Updated today';
  return days === 1 ? 'Updated yesterday' : `Updated ${days} days ago`;
}

export const tickerInput = z
  .string()
  .max(TICKER_MAX_LENGTH, tooLongMessage(TICKER_MAX_LENGTH))
  .transform((value, ctx) => {
    const stored = normalizeTicker(value);
    if (stored === undefined) {
      ctx.addIssue({ code: 'custom', message: TICKER_MESSAGE });
      return z.NEVER;
    }
    return stored;
  });
const sharesInput = z.number().int().min(0).max(MAX_SHARES_MICRO);
const priceInput = z.number().int().min(0).max(MAX_SHARE_PRICE_CENTS);

export const addHoldingInput = z.object({
  ticker: tickerInput,
  payFrequency: z.enum(HOLDING_PAY_FREQUENCIES),
  sharesMicro: sharesInput,
  priceCents: priceInput,
});

export const updateHoldingInput = z
  .object({
    id: z.uuid(),
    sharesMicro: sharesInput.optional(),
    priceCents: priceInput.optional(),
  })
  .refine((value) => value.sharesMicro !== undefined || value.priceCents !== undefined, {
    message: 'Change the shares or the price.',
  });

export const removeHoldingInput = z.object({ id: z.uuid() });

export const recordShareTradeInput = z.object({
  ticker: tickerInput,
  side: z.enum(['buy', 'sell']),
  date: z.iso.date(),
  sharesMicro: sharesInput.min(1),
  priceCents: priceInput.min(1),
  updatePrice: z.boolean().optional(),
});

export const saveBrokerageCashInput = z.object({
  cashCents: z.number().int().min(0).max(MAX_BROKERAGE_CASH_CENTS),
});
