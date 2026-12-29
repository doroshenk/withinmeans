import { billsCovered, type BillsCovered, type CoverableBill } from './billsCovered';
import { billAmountCents } from './billsPage';
import {
  kept,
  moneyIn,
  moneyOut,
  spentPct,
  status,
  type CardMonth,
  type CashflowStatus,
  type MonthCashflow,
} from './cashflow';
import { addMonths, monthOfDate, type YearMonth } from './dates';
import type { DividendItem } from './dividends';
import { monthName } from './firstMonth';
import { shareValueCents } from './holdings';
import { INCOME_TYPES, investmentIncome, type IncomeType } from './investmentIncome';
import { billsForMonth, type RecurringBillTemplate } from './monthBills';
import {
  averageCents,
  formatMoney,
  percentOf,
  proportionOf,
  subCents,
  sumCents,
  type Cents,
} from './money';
import { newMoney } from './moneyMoves';
import type { OptionTradeItem } from './options';
import type { MonthToStart } from './startMonth';
import { otherIncomeTotalCents } from './otherIncome';
import {
  paychecksForMonth,
  paychecksTotalCents,
  type PayScheduleTemplate,
  type PaycheckAmounts,
} from './paychecks';
import {
  BUCKETS,
  splitSetFor,
  type Bucket,
  type BucketAmounts,
  type SplitSettingItem,
} from './splits';

/** Spec §5.12 and §11: a future month is projected from the averages of this many months. */
export const PROJECTION_MONTHS = 3;

export type ReviewBill = CoverableBill & { categoryId: string };

/** One month of a year as stored. */
export interface ReviewMonthInput {
  ym: YearMonth;
  status: 'open' | 'closed' | 'not-started';
  bills: ReviewBill[];
  paychecks: PaycheckAmounts[];
  otherIncome: { amountCents: Cents }[];
  cards: CardMonth[];
  /** Investment income actually moved to checking. */
  checkingMovedCents: Cents;
}

/** One account at the start and end of the year; null where no balance is known. */
export interface ReviewBalanceInput {
  name: string;
  startCents: Cents | null;
  endCents: Cents | null;
}

export interface YearReviewData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  year: number;
  /** The year's twelve months, January first. */
  months: ReviewMonthInput[];
  /** The year before's, to compare with; none started when there is no prior year. */
  previousMonths: ReviewMonthInput[];
  trades: OptionTradeItem[];
  payments: DividendItem[];
  settings: SplitSettingItem[];
  categories: { id: string; name: string; colorIndex: number }[];
  recurring: RecurringBillTemplate[];
  schedules: PayScheduleTemplate[];
  balances: ReviewBalanceInput[];
  /**
   * Unpaid card balances at the start and end of the year; null with no cards. The start is null
   * when last December's was never entered.
   */
  cardsOwed: { startCents: Cents | null; endCents: Cents } | null;
}

/** A difference from the year before. */
export interface Change {
  cents: Cents;
  /** Whole-number percent of the earlier figure; null when it was not above zero. */
  pct: number | null;
}

export interface Compared {
  cents: Cents;
  /** Null with no prior year. */
  change: Change | null;
}

export interface ReviewMonthRow {
  ym: YearMonth;
  name: string;
  projected: boolean;
  moneyInCents: Cents;
  moneyOutCents: Cents;
  keptCents: Cents;
  spentPct: number | null;
  status: CashflowStatus;
  note: string | null;
}

export interface CoveredAt {
  ym: YearMonth;
  name: string;
  pct: number | null;
  fullCount: number;
  count: number;
}

export interface CategoryLine {
  /** A category id, "one-time" or "cards". */
  key: string;
  name: string;
  /** Null for the one-time and card lines. */
  colorIndex: number | null;
  cents: Cents;
  sharePct: number | null;
  /** This line against the largest, for its bar. */
  barPct: number;
  change: Change | null;
}

export interface YearReview {
  year: number;
  /** True for the year still running. */
  preview: boolean;
  previewText: string | null;
  /** True when no month of the year has started. */
  empty: boolean;
  /**
   * What the changes are against: "2025", or only the months both years have
   * ("November–December 2025"). Null with nothing to compare with.
   */
  comparedWith: string | null;
  /** The months that count: started ones, then projected ones. */
  months: ReviewMonthRow[];
  verdict: {
    /** Months that were not "Over". */
    withinCount: number;
    monthCount: number;
    headline: string;
    text: string;
    keptCents: Cents;
    keptPct: number | null;
  };
  totals: {
    moneyIn: Compared;
    moneyOut: Compared;
    investment: Compared;
    kept: Compared;
    paychecksAndOtherCents: Cents;
    movedCents: Cents;
    movedPct: number | null;
    monthlyOutCents: Cents;
    monthlyKeptCents: Cents;
  };
  highlights: {
    best: { ym: YearMonth; name: string; keptCents: Cents } | null;
    toughest: {
      label: 'Toughest month' | 'Tightest month';
      ym: YearMonth;
      name: string;
      keptCents: Cents;
      note: string | null;
      /** The month's largest one-time bill, in words. */
      bill: string | null;
    } | null;
    investment: {
      growthPct: number | null;
      cents: Cents;
      /** The year before's, and this year's, over the months compared. */
      previousCents: Cents | null;
      comparedCents: Cents | null;
      coversPct: number | null;
    };
    category: { name: string; increaseCents: Cents } | null;
  };
  investment: {
    totalCents: Cents;
    byType: { type: IncomeType; cents: Cents; change: Change | null }[];
    byBucket: { bucket: Bucket; cents: Cents; pct: number | null }[];
  };
  covered: {
    movedCents: Cents;
    first: CoveredAt | null;
    latest: CoveredAt | null;
    trend: { ym: YearMonth; pct: number | null; projected: boolean }[];
  };
  spending: { totalCents: Cents; rows: CategoryLine[] };
  balances: {
    rows: (ReviewBalanceInput & { changeCents: Cents | null })[];
    owed: { startCents: Cents | null; endCents: Cents; lessCents: Cents | null } | null;
    /**
     * Over the accounts with both balances, less what is owed where that is known at both ends.
     * Null with no such account.
     */
    overall: { startCents: Cents; endCents: Cents; changeCents: Cents } | null;
  };
  nextYear: {
    nextBill: { name: string; neededCents: Cents } | null;
    overEstimate: string[];
    oneTime: { totalCents: Cents; monthlyCents: Cents };
  };
}

/** A month that counts: stored or projected, with its investment income worked out. */
interface Counted {
  ym: YearMonth;
  projected: boolean;
  bills: ReviewBill[];
  cashflow: MonthCashflow;
  /** Investment income moved to checking. */
  movedCents: Cents;
  income: Record<IncomeType, Cents>;
  /** What the month's money moves are split from (§5.3), week by week; never negative. */
  movable: Record<IncomeType, Cents>[];
}

const PROJECTED_NOTE = 'Projected from your expected paychecks, recurring bills and last 3 months.';
const ONE_TIME = 'one-time';
const CARDS = 'cards';

const isStarted = (month: ReviewMonthInput) => month.status !== 'not-started';
const whole = (cents: Cents) => formatMoney(cents, { whole: true });
const size = (cents: Cents) => (cents < 0 ? subCents(0, cents) : cents);

/** `part` as a signed whole-number percent of `base`; null when `base` is not above zero. */
function pct(part: Cents, base: Cents): number | null {
  if (base <= 0) return null;
  return part < 0 ? -percentOf(size(part), base) : percentOf(part, base);
}

function storedMonth(data: YearReviewData, month: ReviewMonthInput): Counted {
  const { ym, bills, paychecks, otherIncome, cards, checkingMovedCents } = month;
  const income = investmentIncome(ym, { trades: data.trades, dividends: data.payments });
  return {
    ym,
    projected: false,
    bills,
    cashflow: { bills, paychecks, otherIncome, cards, checkingMovedCents },
    movedCents: checkingMovedCents,
    income: income.totals,
    movable: Object.values(income.weeks).map((week) => week.movable),
  };
}

const oneTimeCents = (bills: readonly ReviewBill[]) =>
  sumCents(bills.filter((b) => b.kind === 'one_time').map(billAmountCents));

const cardCents = (month: Counted) =>
  sumCents(month.cashflow.cards.map((card) => card.plannedPaymentCents ?? 0));

/**
 * Spec §5.12: a month still to come. Its expected paychecks and recurring bills, and for what can't
 * be known the average of the last months before it: what was moved to checking, one-time bills,
 * card payments and investment income.
 */
function projectedMonth(data: YearReviewData, ym: YearMonth, recent: Counted[]): Counted {
  // There is always at least one recent month to average.
  const average = (of: (month: Counted) => Cents) => averageCents(recent.map(of)) as Cents;
  const movedCents = average((m) => m.movedCents);
  const recurring: ReviewBill[] = billsForMonth(data.recurring, ym).map((b) => ({
    name: b.name,
    categoryId: b.categoryId,
    estimateCents: b.estimateCents,
    actualCents: null,
    kind: 'recurring',
  }));
  const oneTime = average((m) => oneTimeCents(m.bills));
  const bills: ReviewBill[] =
    oneTime > 0
      ? [
          ...recurring,
          {
            name: 'One-time bills',
            categoryId: ONE_TIME,
            estimateCents: oneTime,
            actualCents: null,
            kind: 'one_time',
          },
        ]
      : recurring;
  const cards = average(cardCents);
  return {
    ym,
    projected: true,
    bills,
    cashflow: {
      bills,
      paychecks: paychecksForMonth(data.schedules, ym).map((p) => ({
        expectedCents: p.expectedCents,
        receivedCents: null,
      })),
      otherIncome: [],
      cards: cards > 0 ? [{ cardId: CARDS, name: 'Cards', plannedPaymentCents: cards }] : [],
      checkingMovedCents: movedCents,
    },
    movedCents,
    income: {
      options: average((m) => m.income.options),
      weekly: average((m) => m.income.weekly),
      monthly: average((m) => m.income.monthly),
      quarterly: average((m) => m.income.quarterly),
    },
    movable: [
      {
        options: average((m) => sumCents(m.movable.map((week) => week.options))),
        weekly: average((m) => sumCents(m.movable.map((week) => week.weekly))),
        monthly: average((m) => sumCents(m.movable.map((week) => week.monthly))),
        quarterly: average((m) => sumCents(m.movable.map((week) => week.quarterly))),
      },
    ],
  };
}

/**
 * The months of the year that count: those started, and those from this month on, projected. A past
 * month never started has nothing; a household with no month at all has nothing to project from.
 */
function countedMonths(data: YearReviewData): Counted[] {
  const history = [...data.previousMonths, ...data.months]
    .filter(isStarted)
    .map((month) => storedMonth(data, month));
  const thisMonth = monthOfDate(data.today);
  return data.months.flatMap((month) => {
    if (isStarted(month)) return [storedMonth(data, month)];
    const before = history.filter((m) => m.ym < month.ym);
    // A month still running is only partly there, so it is averaged only when it is all there is.
    const finished = before.filter((m) => m.ym < thisMonth);
    const recent = (finished.length > 0 ? finished : before).slice(-PROJECTION_MONTHS);
    if (month.ym < thisMonth || recent.length === 0) return [];
    return [projectedMonth(data, month.ym, recent)];
  });
}

/** Spec §5.4: where a month's investment income goes, week by week, by the splits saved for it. */
function bucketsOf(data: YearReviewData, month: Counted): BucketAmounts[] {
  const splits = splitSetFor(data.settings, month.ym);
  return splits === undefined ? [] : month.movable.map((week) => newMoney(week, splits));
}

const incomeCents = (month: Counted) => sumCents(INCOME_TYPES.map((type) => month.income[type]));

function totalsOf(months: Counted[]) {
  const moneyInCents = sumCents(months.map((m) => moneyIn(m.cashflow)));
  const moneyOutCents = sumCents(months.map((m) => moneyOut(m.cashflow)));
  return {
    moneyInCents,
    moneyOutCents,
    keptCents: subCents(moneyInCents, moneyOutCents),
    investmentCents: sumCents(months.map(incomeCents)),
  };
}

const changeFrom = (cents: Cents, before: Cents): Change => {
  const changeCents = subCents(cents, before);
  return { cents: changeCents, pct: pct(changeCents, before) };
};

/** "Roof repair ($1,850 one-time bill)": the month's largest one-time bill. */
function biggestOneTime(bills: readonly ReviewBill[]): string | null {
  const [largest] = bills
    .filter((b) => b.kind === 'one_time')
    .sort((a, b) => billAmountCents(b) - billAmountCents(a) || a.name.localeCompare(b.name));
  return largest === undefined
    ? null
    : `${largest.name} (${whole(billAmountCents(largest))} one-time bill)`;
}

function noteOf(month: Counted, overCount: number, bestYm: YearMonth | null): string | null {
  if (month.projected) return PROJECTED_NOTE;
  const bill = biggestOneTime(month.bills);
  const state = status(month.cashflow);
  if (state === 'over') {
    const only = overCount === 1 ? 'the only month you' : 'you';
    const what = `${only} spent more than came in.`;
    return bill === null ? what.charAt(0).toUpperCase() + what.slice(1) : `${bill} — ${what}`;
  }
  if (month.ym === bestYm) return 'Your best month of the year.';
  if (state === 'tight')
    return `Ran tight: you spent ${spentPct(month.cashflow)}% of what came in.`;
  return bill === null ? null : `${bill}.`;
}

/** The best month kept the most; the earliest of a tie. Projections don't compete. */
function bestOf(actual: Counted[]): Counted | undefined {
  return [...actual].sort((a, b) => kept(b.cashflow) - kept(a.cashflow))[0];
}

/** The month that lost the most; with none over, the one that spent the largest share. */
function toughestOf(actual: Counted[]): Counted | undefined {
  const over = actual.filter((m) => status(m.cashflow) === 'over');
  if (over.length > 0) return over.sort((a, b) => kept(a.cashflow) - kept(b.cashflow))[0];
  return [...actual].sort((a, b) => (spentPct(b.cashflow) ?? 0) - (spentPct(a.cashflow) ?? 0))[0];
}

/** "March and May", "March, May and June": two names or more. */
function listed(names: readonly string[]): string {
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function verdictText(input: {
  months: Counted[];
  spent: number | null;
  keptChange: Change | null;
  comparedWith: string | null;
  buckets: BucketAmounts;
}): string {
  const { months, spent, keptChange, comparedWith, buckets } = input;
  const sentences: string[] = [];
  const isOver = (m: Counted) => status(m.cashflow) === 'over';
  const over = months.filter((m) => !m.projected && isOver(m));
  const toGoOver = months.filter((m) => m.projected && isOver(m)).map((m) => monthName(m.ym));
  const [first] = over;
  if (spent !== null) {
    let tail =
      toGoOver.length > 0 ? ', and no month has gone over yet' : ', and no month went over';
    if (over.length === 1 && first !== undefined) {
      const bill = biggestOneTime(first.bills);
      tail = `, and the one month over was ${monthName(first.ym)}${bill === null ? '' : ` — ${bill}`}`;
    } else if (over.length > 1) {
      tail = `, and ${over.length} months went over: ${listed(over.map((m) => monthName(m.ym)))}`;
    }
    sentences.push(`You spent ${spent}% of your spending money${tail}.`);
  }
  if (toGoOver.length === 1) sentences.push(`${toGoOver.join('')} is projected to go over.`);
  if (toGoOver.length > 1) sentences.push(`${listed(toGoOver)} are projected to go over.`);
  if (keptChange !== null) {
    const how = keptChange.cents < 0 ? 'less' : 'more';
    sentences.push(`You kept ${whole(size(keptChange.cents))} ${how} than in ${comparedWith}.`);
  }
  const reinvested = sumCents([
    buckets.reinvest_weekly,
    buckets.reinvest_monthly,
    buckets.reinvest_quarterly,
  ]);
  if (buckets.savings > 0 || reinvested > 0) {
    sentences.push(
      `Investments also added ${whole(buckets.savings)} to savings and ${whole(reinvested)} to reinvesting.`,
    );
  }
  return sentences.join(' ');
}

/** "January–November", or "January" alone. */
const span = (months: Counted[]): string => {
  const names = months.map((m) => monthName(m.ym));
  return names.length === 1 ? names.join('') : `${names[0]}–${names[names.length - 1]}`;
};

function previewTextOf(year: number, months: Counted[]): string {
  const actual = months.filter((m) => !m.projected);
  const projected = months.filter((m) => m.projected);
  const parts = [
    ...(actual.length > 0 ? [`${span(actual)} actual`] : []),
    ...(projected.length > 0 ? [`${span(projected)} projected`] : []),
  ];
  return `Preview · ${parts.join(', ')} · final on January 1, ${year + 1}`;
}

const monthNumber = (month: Counted) => month.ym.slice(5);

/**
 * The months both years have, so that a year begun partway is not compared with a whole one. The
 * label says which when it is not every month counted.
 */
function likeForLike(year: number, months: Counted[], previous: Counted[]) {
  const earlier = new Set(previous.map(monthNumber));
  const now = months.filter((m) => earlier.has(monthNumber(m)));
  const both = new Set(now.map(monthNumber));
  const before = previous.filter((m) => both.has(monthNumber(m)));
  if (now.length === 0) return { now, before, label: null };
  const label = now.length === months.length ? String(year - 1) : `${span(before)} ${year - 1}`;
  return { now, before, label };
}

/** Recurring bills by category, one-time bills together, and the card payments. */
function spendingByLine(months: Counted[]): Map<string, Cents> {
  const lines = new Map<string, Cents>();
  const add = (key: string, cents: Cents) => lines.set(key, sumCents([lines.get(key) ?? 0, cents]));
  for (const month of months) {
    for (const bill of month.bills) {
      add(bill.kind === 'one_time' ? ONE_TIME : bill.categoryId, billAmountCents(bill));
    }
    const cards = cardCents(month);
    if (cards > 0) add(CARDS, cards);
  }
  return lines;
}

function spendingOf(
  data: YearReviewData,
  months: Counted[],
  compare: { now: Counted[]; before: Counted[] },
): YearReview['spending'] {
  const now = spendingByLine(months);
  const matched = spendingByLine(compare.now);
  const before = spendingByLine(compare.before);
  // A line spent last year and not this one still shows, at nothing.
  for (const key of before.keys()) if (!now.has(key)) now.set(key, 0);
  const totalCents = sumCents([...now.values()]);
  const largest = Math.max(0, ...now.values());
  const nameOf = (key: string) => {
    if (key === ONE_TIME) return { name: 'One-time bills', colorIndex: null };
    if (key === CARDS) return { name: 'Credit cards', colorIndex: null };
    const category = data.categories.find((c) => c.id === key);
    return { name: category?.name ?? 'Other', colorIndex: category?.colorIndex ?? null };
  };
  const rows = [...now].map(([key, cents]): CategoryLine => ({
    key,
    ...nameOf(key),
    cents,
    sharePct: pct(cents, totalCents),
    barPct: pct(cents, largest) ?? 0,
    change:
      compare.now.length === 0 ? null : changeFrom(matched.get(key) ?? 0, before.get(key) ?? 0),
  }));
  rows.sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  return { totalCents, rows };
}

/** The category (not the one-time or card line) that grew the most, if any grew. */
function biggestIncrease(rows: CategoryLine[]): { name: string; increaseCents: Cents } | null {
  const [top] = rows
    .filter((r) => r.key !== ONE_TIME && r.key !== CARDS)
    .flatMap((r) => {
      const increaseCents = r.change?.cents ?? 0;
      return increaseCents > 0 ? [{ name: r.name, increaseCents }] : [];
    })
    .sort((a, b) => b.increaseCents - a.increaseCents);
  return top ?? null;
}

const coveredOf = (month: Counted): BillsCovered => billsCovered(month.bills, month.movedCents);

function coveredAt(month: Counted | undefined): CoveredAt | null {
  if (month === undefined) return null;
  const { pct: share, fullCount, count } = coveredOf(month);
  return { ym: month.ym, name: monthName(month.ym), pct: share, fullCount, count };
}

/** Recurring bills that cost more than their estimate in most of the months they were in. */
function overEstimate(actual: Counted[]): string[] {
  const seen = new Map<string, { over: number; months: number }>();
  for (const bill of actual.flatMap((m) => m.bills)) {
    if (bill.kind !== 'recurring') continue;
    const so = seen.get(bill.name) ?? { over: 0, months: 0 };
    seen.set(bill.name, {
      over: so.over + (billAmountCents(bill) > bill.estimateCents ? 1 : 0),
      months: so.months + 1,
    });
  }
  return [...seen]
    .filter(([, so]) => so.over * 2 > so.months)
    .sort(([a, x], [b, y]) => y.over - x.over || a.localeCompare(b))
    .map(([name]) => name);
}

function balancesOf(data: YearReviewData): YearReview['balances'] {
  const rows = data.balances.map((b) => ({
    ...b,
    changeCents:
      b.startCents === null || b.endCents === null ? null : subCents(b.endCents, b.startCents),
  }));
  const owed = data.cardsOwed;
  // Only accounts known at both ends: otherwise a new account would look like growth.
  const known = data.balances.flatMap((b) =>
    b.startCents === null || b.endCents === null
      ? []
      : [{ startCents: b.startCents, endCents: b.endCents }],
  );
  const debt =
    owed === null || owed.startCents === null
      ? null
      : { startCents: owed.startCents, endCents: owed.endCents };
  const startCents = subCents(sumCents(known.map((k) => k.startCents)), debt?.startCents ?? 0);
  const endCents = subCents(sumCents(known.map((k) => k.endCents)), debt?.endCents ?? 0);
  return {
    rows,
    owed:
      owed === null
        ? null
        : {
            ...owed,
            lessCents: owed.startCents === null ? null : subCents(owed.startCents, owed.endCents),
          },
    overall:
      known.length === 0
        ? null
        : { startCents, endCents, changeCents: subCents(endCents, startCents) },
  };
}

/** Spec §5.12: every section of the Year in review. */
export function yearReview(data: YearReviewData): YearReview {
  const months = countedMonths(data);
  const actual = months.filter((m) => !m.projected);
  const previous = data.previousMonths.filter(isStarted).map((m) => storedMonth(data, m));
  const totals = totalsOf(months);
  const compare = likeForLike(data.year, months, previous);
  const before = compare.label === null ? null : totalsOf(compare.before);
  const matched = totalsOf(compare.now);
  const against = (pick: (t: ReturnType<typeof totalsOf>) => Cents): Compared => ({
    cents: pick(totals),
    change: before === null ? null : changeFrom(pick(matched), pick(before)),
  });

  const best = bestOf(actual);
  const bestYm = best?.ym ?? null;
  const toughest = toughestOf(actual);
  const overCount = actual.filter((m) => status(m.cashflow) === 'over').length;
  const rows = months.map((m): ReviewMonthRow => ({
    ym: m.ym,
    name: monthName(m.ym),
    projected: m.projected,
    moneyInCents: moneyIn(m.cashflow),
    moneyOutCents: moneyOut(m.cashflow),
    keptCents: kept(m.cashflow),
    spentPct: spentPct(m.cashflow),
    status: status(m.cashflow),
    note: noteOf(m, overCount, bestYm),
  }));

  const bucketMonths = months.flatMap((m) => bucketsOf(data, m));
  const bucket = (name: Bucket) => sumCents(bucketMonths.map((added) => added[name]));
  const buckets: BucketAmounts = {
    savings: bucket('savings'),
    checking: bucket('checking'),
    reinvest_weekly: bucket('reinvest_weekly'),
    reinvest_monthly: bucket('reinvest_monthly'),
    reinvest_quarterly: bucket('reinvest_quarterly'),
  };
  const allBuckets = sumCents(BUCKETS.map((name) => buckets[name]));

  const keptTotal = against((t) => t.keptCents);
  const spent = pct(totals.moneyOutCents, totals.moneyInCents);
  const withinCount = rows.filter((r) => r.status !== 'over').length;
  const spending = spendingOf(data, months, compare);

  const first = actual[0];
  const latest = actual[actual.length - 1];
  const latestCovered = latest === undefined ? null : coveredOf(latest);
  // With a year before, against it; otherwise between the first and last finished months.
  const finished = actual.filter((m) => m.ym < monthOfDate(data.today));
  const [from, to] = [finished[0], finished[finished.length - 1]];
  const growthPct =
    before !== null
      ? pct(subCents(matched.investmentCents, before.investmentCents), before.investmentCents)
      : from === undefined || to === undefined
        ? null
        : pct(subCents(incomeCents(to), incomeCents(from)), incomeCents(from));

  const movedCents = sumCents(months.map((m) => m.movedCents));
  const allOneTime = sumCents(months.map((m) => oneTimeCents(m.bills)));
  const monthly = (cents: Cents) => {
    if (months.length === 0) return 0;
    const share = proportionOf(size(cents), 1, months.length);
    return cents < 0 ? subCents(0, share) : share;
  };
  const preview = data.year === Number(monthOfDate(data.today).slice(0, 4));

  return {
    year: data.year,
    preview,
    previewText: preview ? previewTextOf(data.year, months) : null,
    empty: actual.length === 0,
    comparedWith: compare.label,
    months: rows,
    verdict: {
      withinCount,
      monthCount: rows.length,
      headline: `You lived within your means ${withinCount} of ${rows.length} ${rows.length === 1 ? 'month' : 'months'}.`,
      text: verdictText({
        months,
        spent,
        keptChange: keptTotal.change,
        comparedWith: compare.label,
        buckets,
      }),
      keptCents: totals.keptCents,
      keptPct: pct(totals.keptCents, totals.moneyInCents),
    },
    totals: {
      moneyIn: against((t) => t.moneyInCents),
      moneyOut: against((t) => t.moneyOutCents),
      investment: against((t) => t.investmentCents),
      kept: keptTotal,
      paychecksAndOtherCents: sumCents(
        months.flatMap((m) => [
          paychecksTotalCents(m.cashflow.paychecks),
          otherIncomeTotalCents(m.cashflow.otherIncome),
        ]),
      ),
      movedCents,
      movedPct: pct(movedCents, totals.investmentCents),
      monthlyOutCents: monthly(totals.moneyOutCents),
      monthlyKeptCents: monthly(totals.keptCents),
    },
    highlights: {
      best:
        best === undefined
          ? null
          : { ym: best.ym, name: monthName(best.ym), keptCents: kept(best.cashflow) },
      toughest:
        toughest === undefined
          ? null
          : {
              label: overCount > 0 ? 'Toughest month' : 'Tightest month',
              ym: toughest.ym,
              name: monthName(toughest.ym),
              keptCents: kept(toughest.cashflow),
              note: noteOf(toughest, overCount, bestYm),
              bill: biggestOneTime(toughest.bills),
            },
      investment: {
        growthPct,
        cents: totals.investmentCents,
        previousCents: before?.investmentCents ?? null,
        comparedCents: before === null ? null : matched.investmentCents,
        coversPct: latestCovered?.pct ?? null,
      },
      category: biggestIncrease(spending.rows),
    },
    investment: {
      totalCents: totals.investmentCents,
      byType: INCOME_TYPES.map((type) => {
        const sum = (of: Counted[]) => sumCents(of.map((m) => m.income[type]));
        return {
          type,
          cents: sum(months),
          change: before === null ? null : changeFrom(sum(compare.now), sum(compare.before)),
        };
      }),
      byBucket: BUCKETS.map((name) => ({
        bucket: name,
        cents: buckets[name],
        pct: pct(buckets[name], allBuckets),
      })),
    },
    covered: {
      movedCents,
      first: coveredAt(first),
      latest: coveredAt(latest),
      trend: Array.from({ length: 12 }, (_, i) => {
        const ym = addMonths(`${data.year}-01`, i);
        const month = months.find((m) => m.ym === ym);
        return month === undefined
          ? { ym, pct: null, projected: false }
          : { ym, pct: coveredOf(month).pct, projected: month.projected };
      }),
    },
    spending,
    balances: balancesOf(data),
    nextYear: {
      nextBill: latestCovered?.next ?? null,
      overEstimate: overEstimate(actual),
      oneTime: {
        totalCents: allOneTime,
        // Over the months counted: a year begun partway is not spread over twelve.
        monthlyCents: monthly(allOneTime),
      },
    },
  };
}

/**
 * Spec §5.12 "Your balances": what the brokerage held before `date`, valued at today's prices: the
 * shares owned now with the trades from that date on undone, plus the cash then.
 */
export function brokerageValueBefore(input: {
  holdings: readonly { ticker: string; sharesMicro: number; priceCents: Cents }[];
  trades: readonly {
    ticker: string;
    side: 'buy' | 'sell';
    sharesMicro: number;
    date: string;
  }[];
  date: string;
  cashCents: Cents;
}): Cents {
  const values = input.holdings.map((holding) => {
    const shares = input.trades
      .filter((t) => t.ticker === holding.ticker && t.date >= input.date)
      .reduce(
        (owned, t) => (t.side === 'buy' ? owned - t.sharesMicro : owned + t.sharesMicro),
        holding.sharesMicro,
      );
    return shares > 0 ? shareValueCents(shares, holding.priceCents) : 0;
  });
  return sumCents([...values, input.cashCents]);
}

/** What the Year in review page is given: the year's records, and the month it offers to start. */
export type YearReviewPageData = YearReviewData & { toStart: MonthToStart | null };
