import { z } from 'zod';
import type { YearMonth } from './dates';
import type { IncomeType } from './investmentIncome';
import type { Cents } from './money';

export const BUCKETS = ['savings', 'checking', 'reinvest_weekly', 'reinvest_monthly'] as const;
export type Bucket = (typeof BUCKETS)[number];
export const BUCKET_LABELS: Record<Bucket, string> = {
  savings: 'Long-term savings',
  checking: 'Checking',
  reinvest_weekly: 'Reinvest · weekly payers',
  reinvest_monthly: 'Reinvest · monthly payers',
};
export const SPLIT_TYPE_LABELS: Record<IncomeType, string> = {
  options: 'Options premiums',
  weekly: 'Weekly dividends',
  monthly: 'Monthly dividends',
};

/** Whole percents of one income type, by bucket. */
export type Split = Record<Bucket, number>;
export type SplitSet = Record<IncomeType, Split>;

export interface SplitSettingItem {
  /** The first month it applies to. */
  effectiveYm: YearMonth;
  incomeType: IncomeType;
  split: Split;
}

export const SPLIT_PRESET_IDS = ['balanced', 'build_savings', 'reinvest_more'] as const;
export type SplitPresetId = (typeof SPLIT_PRESET_IDS)[number];
export interface SplitPreset {
  id: SplitPresetId;
  label: string;
  description: string;
  splits: SplitSet;
}
export const SPLIT_PRESETS: readonly SplitPreset[] = [];

export type ApplyFrom = 'this' | 'next';

export interface SplitHistoryRow {
  ym: YearMonth;
  upcoming: boolean;
  splits: SplitSet;
  note: string;
}

const todo = (): never => {
  throw new Error('not implemented');
};

export function splitsFor(
  _settings: readonly SplitSettingItem[],
  _ym: YearMonth,
  _incomeType: IncomeType,
): Split | undefined {
  return todo();
}
export function splitSetFor(
  _settings: readonly SplitSettingItem[],
  _ym: YearMonth,
): SplitSet | undefined {
  return todo();
}
export function splitTotal(_split: Split): number {
  return todo();
}
export function splitRemainderText(_split: Split): string {
  return todo();
}
export function splitError(_split: Split): string | undefined {
  return todo();
}
export function splitNumbersText(_split: Split): string {
  return todo();
}
export function splitAmounts(_total: Cents, _split: Split): Record<Bucket, Cents> {
  return todo();
}
export function startingSplitsYm(_firstYm: YearMonth, _currentYm: YearMonth): YearMonth {
  return todo();
}
export function applyFromYm(_currentYm: YearMonth, _applyFrom: ApplyFrom): YearMonth {
  return todo();
}
export function applyFromLabels(_currentYm: YearMonth): Record<ApplyFrom, string> {
  return todo();
}
export function savedSplitsText(_currentYm: YearMonth, _applyFrom: ApplyFrom): string {
  return todo();
}
export function splitHistory(
  _settings: readonly SplitSettingItem[],
  _currentYm: YearMonth,
): SplitHistoryRow[] {
  return todo();
}

export const saveSplitsInput = z.never();
export const saveStartingSplitsInput = z.never();
