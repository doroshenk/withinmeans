import type { YearMonth } from './dates';
import {
  kept,
  moneyIn,
  moneyOut,
  spentPct,
  status,
  type CashflowStatus,
  type MonthCashflow,
} from './cashflow';
import { monthName } from './firstMonth';
import { percentOf, subCents, sumCents, type Cents } from './money';
import { otherIncomeTotalCents } from './otherIncome';
import { paychecksTotalCents } from './paychecks';

/** One month of the year: its records and its investment income. */
export interface YearMonthInput {
  ym: YearMonth;
  /** False for a month that has not been opened; it stays out of every total. */
  started: boolean;
  cashflow: MonthCashflow;
  /** The month's whole investment income, moved or not. */
  investmentCents: Cents;
}

export interface YearRow {
  ym: YearMonth;
  name: string;
  started: boolean;
  /** Paychecks and one-time income. */
  paychecksAndOtherCents: Cents;
  movedCents: Cents;
  moneyInCents: Cents;
  moneyOutCents: Cents;
  netCents: Cents;
  spentPct: number | null;
  status: CashflowStatus | null;
}

export interface YearTotals {
  rows: YearRow[];
  moneyInCents: Cents;
  moneyOutCents: Cents;
  keptCents: Cents;
  spentPct: number | null;
  savingsRatePct: number | null;
  investmentCents: Cents;
  investmentMovedCents: Cents;
  investmentMovedPct: number | null;
  /** Percent change from the first started month's investment income to the latest; null if none. */
  investmentGrowthPct: number | null;
  overMonths: string[];
  tightMonths: string[];
  verdict: string;
}

export interface MonthChanges {
  moneyInCents: Cents;
  moneyOutCents: Cents;
  netCents: Cents;
}

function row(month: YearMonthInput): YearRow {
  const { ym, started, cashflow } = month;
  const name = monthName(ym);
  if (!started) {
    return {
      ym,
      name,
      started,
      paychecksAndOtherCents: 0,
      movedCents: 0,
      moneyInCents: 0,
      moneyOutCents: 0,
      netCents: 0,
      spentPct: null,
      status: null,
    };
  }
  return {
    ym,
    name,
    started,
    paychecksAndOtherCents: sumCents([
      paychecksTotalCents(cashflow.paychecks),
      otherIncomeTotalCents(cashflow.otherIncome),
    ]),
    movedCents: cashflow.checkingMovedCents ?? 0,
    moneyInCents: moneyIn(cashflow),
    moneyOutCents: moneyOut(cashflow),
    netCents: kept(cashflow),
    spentPct: spentPct(cashflow),
    status: status(cashflow),
  };
}

/** A whole-number percent of `part` in `whole`, null when `whole` is not above zero. */
function pctOrNull(part: Cents, whole: Cents): number | null {
  if (whole <= 0) return null;
  return part < 0 ? -percentOf(subCents(0, part), whole) : percentOf(part, whole);
}

/** "March", "January and February", "January, February and March". */
function listNames(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function verdictText(
  pct: number | null,
  over: readonly string[],
  tight: readonly string[],
): string {
  if (pct === null) return 'Nothing has come in yet this year.';
  const overText = over.length === 0 ? 'No months went over.' : `${listNames(over)} went over.`;
  const tightText =
    tight.length === 0
      ? 'No months ran tight.'
      : `${tight.length} ${tight.length === 1 ? 'month' : 'months'} (${tight.join(', ')}) ran tight.`;
  return `You've spent ${pct}% of what came in. ${overText} ${tightText}`;
}

/** Spec §5.6 and §6.1: the year is the sum of its started months. */
export function yearTotals(months: readonly YearMonthInput[]): YearTotals {
  const rows = months.map(row);
  const started = months.filter((m) => m.started);
  const moneyInCents = sumCents(rows.map((r) => r.moneyInCents));
  const moneyOutCents = sumCents(rows.map((r) => r.moneyOutCents));
  const keptCents = sumCents(rows.map((r) => r.netCents));
  const investmentCents = sumCents(started.map((m) => m.investmentCents));
  const investmentMovedCents = sumCents(rows.map((r) => r.movedCents));
  const first = started[0]?.investmentCents ?? 0;
  const latest = started[started.length - 1]?.investmentCents ?? 0;
  const overMonths = rows.filter((r) => r.status === 'over').map((r) => r.name);
  const tightMonths = rows.filter((r) => r.status === 'tight').map((r) => r.name);
  const pct = pctOrNull(moneyOutCents, moneyInCents);
  return {
    rows,
    moneyInCents,
    moneyOutCents,
    keptCents,
    spentPct: pct,
    savingsRatePct: pctOrNull(keptCents, moneyInCents),
    investmentCents,
    investmentMovedCents,
    investmentMovedPct: pctOrNull(investmentMovedCents, investmentCents),
    investmentGrowthPct: pctOrNull(subCents(latest, first), first),
    overMonths,
    tightMonths,
    verdict: verdictText(pct, overMonths, tightMonths),
  };
}

/** Spec §6.1: how a month compares with the one before; null unless both have started. */
export function monthChanges(previous: YearRow, current: YearRow): MonthChanges | null {
  if (!previous.started || !current.started) return null;
  return {
    moneyInCents: subCents(current.moneyInCents, previous.moneyInCents),
    moneyOutCents: subCents(current.moneyOutCents, previous.moneyOutCents),
    netCents: subCents(current.netCents, previous.netCents),
  };
}

/** "+$1.0k", "−$0.9k": the month chip's net in thousands, halves rounded up. */
export function netChipText(netCents: Cents): string {
  const sign = netCents > 0 ? '+' : netCents < 0 ? '−' : '';
  const tenths = percentOf(netCents < 0 ? subCents(0, netCents) : netCents, 1_000_000);
  return `${sign}$${Math.floor(tenths / 10)}.${tenths % 10}k`;
}
