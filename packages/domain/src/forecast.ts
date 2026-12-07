import { Temporal } from 'temporal-polyfill';
import type { BillKind } from './billsPage';
import {
  addMonths,
  daysInMonth,
  formatMonthDay,
  formatShortDate,
  shiftWeeks,
  type Week,
} from './dates';
import { monthName } from './firstMonth';
import { incomeMonth, type IncomeData } from './incomePage';
import { addCents, formatMoney, percentOf, subCents, type Cents } from './money';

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
  deposits: {
    kind: 'paycheck' | 'income';
    name: string;
    date: string;
    amountCents: Cents;
    /** A paycheck already marked received, with a date still to come. */
    received?: boolean;
  }[];
  /** This week's money for checking that has not been moved. */
  move: { week: Week; date: string; amountCents: Cents } | null;
  /** Cards with no statement this month. */
  missingCards: string[];
  /** A card due next month, within the forecast, has no statement for it yet. */
  nextCardsMissing: boolean;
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

const addDays = (date: string, days: number): string =>
  Temporal.PlainDate.from(date).add({ days }).toString();

const monthEndOf = (date: string): string => `${date.slice(0, 7)}-${daysInMonth(date.slice(0, 7))}`;

/** Spec §5.8: the forecast runs to the end of the month, plus 2 weeks. */
export function forecastEnd(today: string): string {
  return shiftWeeks(monthEndOf(today), 2);
}

/** The first day from today on which a paycheck is still expected. */
export function nextPayday(data: ForecastData): string | null {
  // "YYYY-MM-DD" strings sort in calendar order.
  const [first] = data.deposits
    .filter((d) => d.kind === 'paycheck' && d.received !== true && d.date >= data.today)
    .map((d) => d.date)
    .sort();
  return first ?? null;
}

interface Entry {
  date: string;
  name: string;
  detail: string;
  amountCents: Cents;
}

/**
 * A paycheck still expected counts from today on. One already received, and one-time income, dated
 * today or earlier is already in the balance. A late payday moves a week.
 */
function depositEntries(data: ForecastData, late: boolean): Entry[] {
  const payday = late ? nextPayday(data) : null;
  return data.deposits
    .filter((d) =>
      d.kind === 'paycheck' && d.received !== true ? d.date >= data.today : d.date > data.today,
    )
    .map((d) => {
      const entry = { date: d.date, name: d.name, amountCents: d.amountCents };
      if (d.kind === 'income') return { ...entry, detail: 'One-time income' };
      const paycheck = { ...entry, name: `Paycheck · ${d.name}` };
      if (d.received === true) return { ...paycheck, detail: 'Received' };
      if (d.date !== payday) return { ...paycheck, detail: 'Expected' };
      return { ...paycheck, date: shiftWeeks(d.date, 1), detail: 'Expected · a week late' };
    });
}

function moveEntries(move: ForecastData['move']): Entry[] {
  if (move === null) return [];
  return [
    {
      date: move.date,
      name: `Week ${move.week} money move`,
      detail: 'Planned transfer from investments',
      amountCents: move.amountCents,
    },
  ];
}

/** Something owed: one already overdue counts today. */
function owed(today: string, date: string, name: string, what: string, amountCents: Cents): Entry {
  const overdue = date < today;
  return {
    date: overdue ? today : date,
    name,
    detail: overdue ? `${what} · overdue since ${formatMonthDay(date)}` : what,
    amountCents: subCents(0, amountCents),
  };
}

function billEntries({ today, bills }: ForecastData): Entry[] {
  return (
    bills
      // A month not started has no record of what was paid, so only what is ahead counts.
      .filter((b) => b.preview !== true || b.dueDate >= today)
      .map((b) => {
        const kind = b.kind === 'recurring' ? 'Recurring bill' : 'One-time bill';
        const entry = owed(today, b.dueDate, b.name, kind, b.amountCents);
        if (b.dueDate < today) return entry;
        return { ...entry, detail: `${kind} · ${b.autopay ? 'autopay' : 'unpaid'}` };
      })
  );
}

function cardEntries({ today, cards }: ForecastData): Entry[] {
  return cards
    .filter((c) => c.plannedCents > 0)
    .map((c) => {
      const entry = owed(today, c.dueDate, c.name, 'Planned payment', c.plannedCents);
      if (c.dueDate < today || c.plannedCents < c.statementCents) return entry;
      return { ...entry, detail: 'Planned payment · full balance' };
    });
}

/** The first of the lowest of these points. */
function lowest(points: readonly LowPoint[], start: LowPoint): LowPoint {
  return points.reduce((low, point) => (point.cents < low.cents ? point : low), start);
}

/**
 * Spec §5.8: the checking balance for each day to the end of the month plus 2 weeks, with money in
 * before money out on a day. Null until checking has a balance.
 */
export function checkingForecast(
  data: ForecastData,
  { late = false }: { late?: boolean } = {},
): Forecast | null {
  const { today, balanceCents, cushionCents } = data;
  if (balanceCents === null) return null;
  const end = forecastEnd(today);
  const entries = [
    ...depositEntries(data, late),
    ...moveEntries(data.move),
    ...billEntries(data),
    ...cardEntries(data),
  ]
    .filter((e) => e.date <= end)
    // The sort is stable, and money in is listed first above, so it stays first on its day.
    .sort((a, b) => a.date.localeCompare(b.date));

  let running = balanceCents;
  const after = entries.map((entry) => {
    running = addCents(running, entry.amountCents);
    return { ...entry, balanceCents: running };
  });

  const top = after.reduce(
    (most, row) => (row.balanceCents > most ? row.balanceCents : most),
    balanceCents > cushionCents ? balanceCents : cushionCents,
  );
  const pct = (cents: Cents): number => (cents > 0 ? percentOf(cents, top) : 0);

  const monthEnd = monthEndOf(today);
  const weekEnd = addDays(today, 6);
  const start: LowPoint = { cents: balanceCents, date: today };
  const points = after.map((row) => ({ cents: row.balanceCents, date: row.date }));
  const thisMonth = points.filter((p) => p.date <= monthEnd);
  const [first, ...rest] = points.filter((p) => p.date > monthEnd);
  const afterMonth = first === undefined ? null : lowest(rest, first);

  return {
    rows: after.map((row) => ({ ...row, barPct: pct(row.balanceCents) })),
    startBarPct: pct(balanceCents),
    cushionPct: pct(cushionCents),
    endCents: thisMonth.at(-1)?.cents ?? balanceCents,
    month: lowest(thisMonth, start),
    week: lowest(
      points.filter((p) => p.date <= weekEnd),
      start,
    ),
    later: afterMonth !== null && afterMonth.cents < cushionCents ? afterMonth : null,
  };
}

/** "$1,000" for a whole number of dollars, otherwise "$1,500.50". */
export function cushionAmountText(cents: Cents): string {
  const full = formatMoney(cents);
  return full.endsWith('.00') ? full.slice(0, -3) : full;
}

/** "Lowest $1,072.12 today · $72.12 above your $1,000 cushion" */
export function lowestText(low: LowPoint, cushionCents: Cents, today: string): string {
  const when = low.date === today ? 'today' : `on ${formatShortDate(low.date)}`;
  const under = low.cents < cushionCents;
  const gap = under ? subCents(cushionCents, low.cents) : subCents(low.cents, cushionCents);
  return `Lowest ${formatMoney(low.cents)} ${when} · ${formatMoney(gap)} ${under ? 'below' : 'above'} your ${cushionAmountText(cushionCents)} cushion`;
}

function toneOf(low: LowPoint, cushionCents: Cents): ForecastVerdict['tone'] {
  if (low.cents < 0) return 'short';
  return low.cents < cushionCents ? 'low' : 'good';
}

/** The answer to "Will checking cover the rest of {month}?". */
export function forecastVerdict(forecast: Forecast, data: ForecastData): ForecastVerdict {
  const month = monthName(data.today.slice(0, 7));
  const tone = toneOf(forecast.month, data.cushionCents);
  const titles = {
    good: `Yes — checking covers the rest of ${month}`,
    low: `Careful — checking dips below your cushion in ${month}`,
    short: `No — checking runs short in ${month}`,
  };
  const low = lowestText(forecast.month, data.cushionCents, data.today);
  return {
    tone,
    title: titles[tone],
    text: `${low}. Ends the month at ${formatMoney(forecast.endCents)}.`,
  };
}

/** The dashboard's line about the next 7 days. */
export function weekForecastLine(forecast: Forecast, data: ForecastData): ForecastVerdict {
  const tone = toneOf(forecast.week, data.cushionCents);
  const titles = {
    good: 'Checking covers the week',
    low: 'Checking dips below your cushion this week',
    short: 'Checking runs short this week',
  };
  return {
    tone,
    title: titles[tone],
    text: lowestText(forecast.week, data.cushionCents, data.today),
  };
}

export function laterText(low: LowPoint): string {
  return `Below your cushion on ${formatShortDate(low.date)}: ${formatMoney(low.cents)}`;
}

export function lateLabel(payday: string): string {
  return `What if the ${formatMonthDay(payday)} paycheck is a week late?`;
}

export function forecastNote(
  missingCards: readonly string[],
  today: string,
  nextCardsMissing = false,
): string {
  const ym = today.slice(0, 7);
  const notes = ['The dark tick on each bar is your cushion.'];
  if (missingCards.length > 0) {
    const one = missingCards.length === 1;
    const names = new Intl.ListFormat('en-US').format(missingCards);
    notes.push(
      `${names} ${one ? 'has' : 'have'} no ${monthName(ym)} balance yet, so ${one ? 'it isn’t' : 'they aren’t'} counted.`,
    );
  }
  if (nextCardsMissing) {
    notes.push(
      `Card payments in ${monthName(addMonths(ym, 1))} without a balance yet aren’t counted.`,
    );
  }
  return notes.join(' ');
}

/**
 * This week's money for checking that has not been moved, expected on the week's last day. Later
 * weeks are not guessed at.
 */
export function plannedCheckingMove(income: IncomeData): ForecastData['move'] {
  if (income.status !== 'open') return null;
  const { moves, currentWeek } = incomeMonth(income);
  if (moves === undefined || currentWeek === null) return null;
  const { done, availableCents } = moves.weeks[currentWeek].buckets.checking;
  if (done || availableCents <= 0) return null;
  const date =
    currentWeek === 4
      ? monthEndOf(income.today)
      : `${income.ym}-${String(currentWeek * 7).padStart(2, '0')}`;
  return { week: currentWeek, date, amountCents: availableCents };
}
