import { Temporal } from 'temporal-polyfill';
import { z } from 'zod';
import {
  addMonths,
  formatMonthDay,
  week,
  weekRangeText,
  type Week,
  type YearMonth,
  monthOfDate,
  weeksIn,
  WEEKS_FROM,
} from './dates';
import { dividendIncomeType, type DividendIncomeType, type DividendItem } from './dividends';
import { monthName } from './firstMonth';
import type { HoldingItem } from './holdings';
import { investmentIncome, type IncomeByType, type MonthIncome } from './investmentIncome';
import { formatMoney, percentOf, subCents, sumCents, type Cents } from './money';
import {
  defaultMoveCents,
  moneyMoves,
  type MoneyMoveItem,
  type MonthMoves,
  type WeekMoves,
} from './moneyMoves';
import type { OptionStatus, OptionTradeItem } from './options';
import {
  isReinvestBucket,
  reinvestSuggestion,
  suggestionText,
  type ReinvestHolding,
} from './reinvest';
import {
  BUCKETS,
  splitSetFor,
  type Bucket,
  type BucketAmounts,
  type Split,
  type SplitSet,
  type SplitSettingItem,
} from './splits';

export type IncomeMonthStatus = 'open' | 'closed' | 'not-started';

/** What the Investment income page and the sidebar card work from. */
export interface IncomeData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  /** The month shown. */
  ym: YearMonth;
  status: IncomeMonthStatus;
  /** Every trade and payment: the month before is compared against too. */
  trades: OptionTradeItem[];
  payments: DividendItem[];
  holdings: HoldingItem[];
  settings: SplitSettingItem[];
  carryIn: BucketAmounts;
  /** The month's checked-off moves. */
  moves: MoneyMoveItem[];
}

export interface IncomeMonth {
  income: MonthIncome;
  /** Undefined before the household's first splits; there are no moves without them. */
  splits: SplitSet | undefined;
  moves: MonthMoves | undefined;
  /** The week it is now, when the month shown is this month. */
  currentWeek: Week | null;
}

export type MoveWeekState = 'nothing' | 'to-do' | 'done' | 'upcoming';

export interface MoveWeekCard {
  week: Week;
  /** "Nov 15 – 21" */
  range: string;
  isCurrent: boolean;
  startsOpen: boolean;
  state: MoveWeekState;
  /** The week's investment income as shown. */
  shown: IncomeByType;
  incomeCents: Cents;
  /** "3 weekly/daily payments · CONY paid" */
  activity: string;
  moves: WeekMoves;
}

export interface MoveSuggestion {
  text: string;
  /** Whether "Use" has anything to record. */
  canUse: boolean;
}

export type MovesCard =
  | {
      kind: 'ready';
      week: Week;
      range: string;
      doneCount: number;
      /** What is still to move this week. */
      readyCents: Cents;
    }
  | { kind: 'no-splits' }
  | { kind: 'not-started'; month: string }
  | { kind: 'nothing' };

export interface OptionTradeRow {
  trade: OptionTradeItem;
  statusLabel: string;
  /** What was kept: the premium, less any buy-back. */
  keptCents: Cents;
  caption: string;
  closedOut: boolean;
}

export interface OptionsMonth {
  collectedCents: Cents;
  paidCents: Cents;
  netCents: Cents;
  openCount: number;
  rows: OptionTradeRow[];
}

export interface TickerPayments {
  ticker: string;
  /** Undefined once the ticker is no longer held. */
  holding: HoldingItem | undefined;
  totalCents: Cents;
  /** The month's payments, newest first. */
  payments: DividendItem[];
}

const inMonth = (date: string | null, ym: YearMonth) => date !== null && monthOfDate(date) === ym;

/** The month's income, splits and money moves, by the rules of spec §5.3 and §5.4. */
export function incomeMonth(data: IncomeData): IncomeMonth {
  const { ym, today, carryIn } = data;
  const income = investmentIncome(ym, { trades: data.trades, dividends: data.payments });
  const splits = splitSetFor(data.settings, ym);
  return {
    income,
    splits,
    moves: splits && moneyMoves({ income, splits, carryIn, moves: data.moves }),
    currentWeek: inMonth(today, ym) ? week(Temporal.PlainDate.from(today)) : null,
  };
}

const counted = (count: number, one: string): string[] =>
  count === 0 ? [] : [`${count} ${one}${count === 1 ? '' : 's'}`];

/** What came in during a week, in words. */
function weekActivity(data: IncomeData, n: Week): string {
  const inWeek = (date: string | null) =>
    date !== null && inMonth(date, data.ym) && week(Temporal.PlainDate.from(date)) === n;
  const paid = data.payments.filter((p) => inWeek(p.date));
  // Monthly and quarterly payers are named: each pays once in the week.
  const monthly = [
    ...new Set(paid.filter((p) => p.incomeType !== 'weekly').map((p) => p.ticker)),
  ].sort();
  const parts = [
    ...counted(data.trades.filter((t) => inWeek(t.openDate)).length, 'options trade'),
    ...counted(
      data.trades.filter((t) => t.closeCostCents !== null && inWeek(t.closeDate)).length,
      'buy-back',
    ),
    ...counted(paid.filter((p) => p.incomeType === 'weekly').length, 'weekly/daily payment'),
    ...(monthly.length > 0 ? [`${monthly.join(', ')} paid`] : []),
  ];
  return parts.length > 0 ? parts.join(' · ') : 'Nothing logged yet';
}

function weekState(moves: WeekMoves, upcoming: boolean): MoveWeekState {
  if (upcoming && moves.doneCount === 0) return 'upcoming';
  const wanted = BUCKETS.map((bucket) => moves.buckets[bucket]).filter(
    (row) => row.done || row.availableCents > 0,
  );
  if (wanted.length === 0) return 'nothing';
  return wanted.every((row) => row.done) ? 'done' : 'to-do';
}

/** Spec §6.6: the four week cards; the current week's starts open. None before the splits. */
export function moveWeekCards(data: IncomeData): MoveWeekCard[] {
  const { income, moves, currentWeek } = incomeMonth(data);
  if (moves === undefined) return [];
  const thisMonth = monthOfDate(data.today);
  return weeksIn(data.ym).map((n) => {
    const isCurrent = n === currentWeek;
    const upcoming = data.ym > thisMonth || (currentWeek !== null && n > currentWeek);
    return {
      week: n,
      range: weekRangeText(data.ym, n),
      isCurrent,
      startsOpen: isCurrent,
      state: weekState(moves.weeks[n], upcoming),
      shown: income.weeks[n].shown,
      incomeCents: income.weeks[n].totalCents,
      activity: weekActivity(data, n),
      moves: moves.weeks[n],
    };
  });
}

export function weeksDoneText(cards: readonly MoveWeekCard[]): string {
  return `${cards.filter((card) => card.state === 'done').length} of ${cards.length} weeks done`;
}

/** Said instead of a suggestion when no payer in the bucket has a price. */
export const ADD_PRICES_TEXT = 'Add prices to get suggestions';

/** Spec §5.5 and §6.6: what a bucket's row suggests doing with its available cash. */
export function moveSuggestion(
  bucket: Bucket,
  availableCents: Cents,
  holdings: readonly ReinvestHolding[],
): MoveSuggestion {
  if (availableCents <= 0) return { text: 'Nothing to move', canUse: false };
  if (!isReinvestBucket(bucket))
    return { text: `Move all ${formatMoney(availableCents)}`, canUse: true };
  const suggestion = reinvestSuggestion(bucket, holdings, availableCents);
  if (suggestion.eligibleCount === 0) {
    return { text: ADD_PRICES_TEXT, canUse: false };
  }
  return { text: suggestionText(suggestion), canUse: suggestion.buys.length > 0 };
}

/** Spec §5.4: the sidebar's "This week's money moves", for the current week of the month. */
export function movesCard(data: IncomeData): MovesCard {
  const { moves, currentWeek } = incomeMonth(data);
  if (moves === undefined) return { kind: 'no-splits' };
  if (data.status === 'not-started') return { kind: 'not-started', month: monthName(data.ym) };
  if (currentWeek === null) return { kind: 'nothing' };
  const { totals, doneCount } = moves.weeks[currentWeek];
  if (totals.availableCents <= 0 && doneCount === 0) return { kind: 'nothing' };
  return {
    kind: 'ready',
    week: currentWeek,
    range: weekRangeText(data.ym, currentWeek),
    doneCount,
    // What is left: money already moved is no longer waiting.
    readyCents: defaultMoveCents(totals.carryOutCents),
  };
}

const CAPTION: Record<Bucket, string> = {
  savings: 'savings',
  checking: 'checking',
  reinvest_weekly: 'reinvest weekly',
  reinvest_monthly: 'reinvest monthly',
  reinvest_quarterly: 'reinvest quarterly',
};

/** "25% checking · 75% reinvest weekly" */
export function splitCaption(split: Split): string {
  return BUCKETS.filter((bucket) => split[bucket] > 0)
    .map((bucket) => `${split[bucket]}% ${CAPTION[bucket]}`)
    .join(' · ');
}

/** "↑ 6% vs. October"; null when the month before had no income to compare with. */
export function monthChangeText(data: IncomeData): string | null {
  const sources = { trades: data.trades, dividends: data.payments };
  const before = addMonths(data.ym, -1);
  const previousCents = investmentIncome(before, sources).totalCents;
  if (previousCents <= 0) return null;
  const changeCents = subCents(investmentIncome(data.ym, sources).totalCents, previousCents);
  const sizeCents = changeCents < 0 ? subCents(0, changeCents) : changeCents;
  const percent = percentOf(sizeCents, previousCents);
  if (percent === 0) return `Same as ${monthName(before)}`;
  return `${changeCents > 0 ? '↑' : '↓'} ${percent}% vs. ${monthName(before)}`;
}

const STATUS_LABELS: Record<OptionStatus, string> = {
  open: 'Open',
  expired: 'Expired · kept all',
  closed: 'Bought to close',
  rolled: 'Rolled',
  assigned: 'Assigned',
};

function optionRow(trade: OptionTradeItem): OptionTradeRow {
  const { status, premiumCents, closeCostCents } = trade;
  const closedOut = status !== 'open';
  let caption = closedOut ? 'Kept the full premium' : 'Collected · not closed yet';
  if (closeCostCents !== null) {
    const how = status === 'rolled' ? 'roll' : 'close';
    caption = `${formatMoney(premiumCents)} − ${formatMoney(closeCostCents)} to ${how}`;
  }
  return {
    trade,
    statusLabel: STATUS_LABELS[status],
    keptCents: subCents(premiumCents, closeCostCents ?? 0),
    caption,
    closedOut,
  };
}

/** Spec §6.6, the Options tab: the month's totals, and its trades with those still open in it. */
export function optionsMonth(data: IncomeData): OptionsMonth {
  const { ym, trades } = data;
  const opened = trades.filter((t) => inMonth(t.openDate, ym));
  const closed = trades.filter((t) => inMonth(t.closeDate, ym));
  const collectedCents = sumCents(opened.map((t) => t.premiumCents));
  const paidCents = sumCents(closed.map((t) => t.closeCostCents ?? 0));
  const listed = trades.filter(
    (t) =>
      opened.includes(t) ||
      closed.includes(t) ||
      (t.status === 'open' && monthOfDate(t.openDate) <= ym),
  );
  return {
    collectedCents,
    paidCents,
    netCents: subCents(collectedCents, paidCents),
    openCount: trades.filter((t) => t.status === 'open').length,
    rows: listed.sort((a, b) => b.openDate.localeCompare(a.openDate)).map(optionRow),
  };
}

/** What a buy-back does, said before it is saved. */
export function buyBackPreviewText(input: {
  premiumCents: Cents;
  costCents: Cents;
  date: string;
  today: string;
}): string {
  const { premiumCents, costCents, date, today } = input;
  const weekOf = (day: string) => week(Temporal.PlainDate.from(day));
  const thisWeek = monthOfDate(date) === monthOfDate(today) && weekOf(date) === weekOf(today);
  const when = thisWeek ? 'this week' : `${formatMonthDay(date).slice(0, 3)} week ${weekOf(date)}`;
  const kept = formatMoney(subCents(premiumCents, costCents));
  const cost = formatMoney(costCents);
  return `Net kept ${kept} (${formatMoney(premiumCents)} − ${cost}) · ${cost} comes off ${when}’s options income`;
}

/**
 * Spec §6.6, the dividend tabs: each ticker that pays this way, or was paid this way in the
 * month, by ticker.
 */
export function tickerPayments(data: IncomeData, type: DividendIncomeType): TickerPayments[] {
  const paid = data.payments.filter((p) => p.incomeType === type && inMonth(p.date, data.ym));
  const payers = data.holdings.filter((h) => dividendIncomeType(h.payFrequency) === type);
  const tickers = [...new Set([...payers, ...paid].map((item) => item.ticker))].sort();
  return tickers.map((ticker) => {
    const payments = paid
      .filter((p) => p.ticker === ticker)
      .sort((a, b) => b.date.localeCompare(a.date));
    return {
      ticker,
      holding: data.holdings.find((h) => h.ticker === ticker),
      totalCents: sumCents(payments.map((p) => p.amountCents)),
      payments,
    };
  });
}

/** The tickers a new payment can be logged for on a tab. */
export function payingTickers(data: IncomeData, type: DividendIncomeType): string[] {
  return data.holdings
    .filter((h) => dividendIncomeType(h.payFrequency) === type)
    .map((h) => h.ticker)
    .sort();
}

export function paidThisMonthText(tickers: readonly TickerPayments[]): string {
  return `${tickers.filter((t) => t.payments.length > 0).length} of ${tickers.length} paid this month`;
}

/** The Monday the daily grid starts on: this week's, or in another month the 1st's. */
export function defaultGridWeek(data: Pick<IncomeData, 'ym' | 'today'>): string {
  const thisMonth = inMonth(data.today, data.ym);
  const day = Temporal.PlainDate.from(thisMonth ? data.today : `${data.ym}-01`);
  const monday = day.subtract({ days: day.dayOfWeek - 1 });
  // A 1st on a weekend has no weekday of the month in its own week.
  // A month made of whole weeks has its first week's weekdays.
  const outside = !thisMonth && data.ym < WEEKS_FROM && day.dayOfWeek > 5;
  return (outside ? monday.add({ weeks: 1 }) : monday).toString();
}

const PRICE_GROUPS: readonly { label: string; type: DividendIncomeType }[] = [
  { label: 'Weekly & daily payers', type: 'weekly' },
  { label: 'Monthly payers', type: 'monthly' },
  { label: 'Quarterly payers', type: 'quarterly' },
];

/** Spec §5.5: the holdings the suggestions buy from, by bucket, cheapest first. */
export function priceGroups(
  holdings: readonly HoldingItem[],
): { label: string; holdings: HoldingItem[] }[] {
  return PRICE_GROUPS.map(({ label, type }) => ({
    label,
    holdings: holdings
      .filter((h) => dividendIncomeType(h.payFrequency) === type)
      .sort((a, b) => a.priceCents - b.priceCents || a.ticker.localeCompare(b.ticker, 'en')),
  })).filter((group) => group.holdings.length > 0);
}

export function newThisWeekText(shown: IncomeByType): string {
  // Quarterly dividends only show in a week they came in: most weeks have none.
  const quarterly = shown.quarterly === 0 ? '' : ` · Quarterly ${formatMoney(shown.quarterly)}`;
  return `New this week: Options ${formatMoney(shown.options)} · Weekly ${formatMoney(shown.weekly)} · Monthly ${formatMoney(shown.monthly)}${quarterly}`;
}

/** The date a new payment starts with: today, or in an earlier month its first day. */
export function newPaymentDate({ ym, today }: Pick<IncomeData, 'ym' | 'today'>): string {
  return ym < monthOfDate(today) ? `${ym}-01` : today;
}

/** Whether the page has anything yet; without it, it shows its empty state (spec §6.14). */
export function hasInvestmentData(data: IncomeData): boolean {
  return (
    [data.holdings, data.trades, data.payments, data.moves].some((list) => list.length > 0) ||
    BUCKETS.some((bucket) => data.carryIn[bucket] !== 0)
  );
}

export const incomePageInput = z.object({
  ym: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});

/** Every ticker that can be paid, whichever tab it is on. */
export function allPayingTickers(data: IncomeData): string[] {
  return [
    ...payingTickers(data, 'weekly'),
    ...payingTickers(data, 'monthly'),
    ...payingTickers(data, 'quarterly'),
  ].sort();
}
