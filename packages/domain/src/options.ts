import { z } from 'zod';
import { Temporal } from 'temporal-polyfill';
import { formatMonthDay, monthOf, week, type Week, type YearMonth } from './dates';
import { MAX_SHARE_PRICE_CENTS, sharesText, tickerInput } from './holdings';
import { addCents, formatMoney, subCents, type Cents } from './money';

export const OPTION_KINDS = ['put', 'call'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];

export const OPTION_STATUSES = ['open', 'expired', 'closed', 'rolled', 'assigned'] as const;
export type OptionStatus = (typeof OPTION_STATUSES)[number];

/** $10,000,000 of premium or buy-back cost in one trade. */
export const MAX_OPTION_CENTS = 1_000_000_000;
export const MAX_OPTION_CONTRACTS = 10_000;

export interface OptionTradeItem {
  id: string;
  ticker: string;
  kind: OptionKind;
  strikeCents: Cents;
  /** "YYYY-MM-DD", like the other dates. */
  expiration: string;
  contracts: number;
  openDate: string;
  /** For all the contracts. */
  premiumCents: Cents;
  status: OptionStatus;
  closeDate: string | null;
  /** What was paid to buy it back; null unless closed or rolled. */
  closeCostCents: Cents | null;
  rolledFromId: string | null;
}

export type OptionAction =
  { action: 'expired'; today: string } | { action: 'closed' | 'rolled' | 'assigned'; date: string };

export interface SharesPrompt {
  ticker: string;
  side: 'buy' | 'sell';
  sharesMicro: number;
  priceCents: Cents;
  date: string;
  text: string;
}

const SHARES_PER_CONTRACT = 100;
const MICRO_PER_SHARE = 1_000_000;
const TERMS_MESSAGE = 'The expiration can’t be before the trade is opened.';

/**
 * Spec §5.3: options income of month `ym`, by week: the premiums of trades opened that week, less
 * the buy-back costs paid that week. A week can be negative; `movableIncome` says what that means
 * for the money moves.
 */
export function optionsIncomeByWeek(
  trades: readonly OptionTradeItem[],
  ym: YearMonth,
): Record<Week, Cents> {
  const income: Record<Week, Cents> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const count = (date: string, apply: (total: Cents) => Cents) => {
    const day = Temporal.PlainDate.from(date);
    if (monthOf(day) === ym) income[week(day)] = apply(income[week(day)]);
  };
  for (const trade of trades) {
    count(trade.openDate, (total) => addCents(total, trade.premiumCents));
    const { closeDate, closeCostCents } = trade;
    if (closeDate !== null && closeCostCents !== null) {
      count(closeDate, (total) => subCents(total, closeCostCents));
    }
  }
  return income;
}

/** Why an action cannot be taken on a trade, if it cannot. Dates are "YYYY-MM-DD". */
export function optionActionError(
  trade: Pick<OptionTradeItem, 'status' | 'openDate' | 'expiration'>,
  action: OptionAction,
): string | undefined {
  if (trade.status !== 'open') return 'This trade is already closed out.';
  if (action.action === 'expired') {
    return action.today < trade.expiration
      ? `This trade doesn’t expire until ${formatMonthDay(trade.expiration)}.`
      : undefined;
  }
  return action.date < trade.openDate
    ? `The date can’t be before the trade was opened (${formatMonthDay(trade.openDate)}).`
    : undefined;
}

export function optionTermsError(terms: {
  openDate: string;
  expiration: string;
}): string | undefined {
  return terms.expiration < terms.openDate ? TERMS_MESSAGE : undefined;
}

/**
 * Spec §5.3: assignment never changes holdings. This says which share trade to record on Accounts:
 * an assigned put buys the shares at the strike, an assigned call sells them.
 */
export function recordSharesPrompt(trade: OptionTradeItem): SharesPrompt | null {
  if (trade.status !== 'assigned' || trade.closeDate === null) return null;
  const side = trade.kind === 'put' ? 'buy' : 'sell';
  const sharesMicro = trade.contracts * SHARES_PER_CONTRACT * MICRO_PER_SHARE;
  const what = side === 'buy' ? 'buy' : 'sale';
  return {
    ticker: trade.ticker,
    side,
    sharesMicro,
    priceCents: trade.strikeCents,
    date: trade.closeDate,
    text: `${trade.ticker} ${trade.kind} assigned ${formatMonthDay(trade.closeDate)}: record the ${what} of ${sharesText(sharesMicro)} shares at ${formatMoney(trade.strikeCents)}.`,
  };
}

const idInput = z.object({ id: z.uuid() });
const strikeInput = z.number().int().min(1).max(MAX_SHARE_PRICE_CENTS);
const contractsInput = z.number().int().min(1).max(MAX_OPTION_CONTRACTS);
const premiumInput = z.number().int().min(1).max(MAX_OPTION_CENTS);
const costInput = z.number().int().min(0).max(MAX_OPTION_CENTS);

export const logOptionTradeInput = z
  .object({
    ticker: tickerInput,
    kind: z.enum(OPTION_KINDS),
    strikeCents: strikeInput,
    expiration: z.iso.date(),
    contracts: contractsInput,
    openDate: z.iso.date(),
    premiumCents: premiumInput,
  })
  .refine((value) => optionTermsError(value) === undefined, { message: TERMS_MESSAGE });

export const expireOptionTradeInput = idInput;
export const removeOptionTradeInput = idInput;
export const assignOptionTradeInput = idInput.extend({ date: z.iso.date() });
export const closeOptionTradeInput = assignOptionTradeInput.extend({ costCents: costInput });

/** The new trade opens on the day the old one is bought back. */
export const rollOptionTradeInput = closeOptionTradeInput
  .extend({
    strikeCents: strikeInput,
    expiration: z.iso.date(),
    contracts: contractsInput,
    premiumCents: premiumInput,
  })
  .refine((value) => optionTermsError({ ...value, openDate: value.date }) === undefined, {
    message: TERMS_MESSAGE,
  });
