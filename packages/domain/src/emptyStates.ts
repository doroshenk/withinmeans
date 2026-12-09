import type { DashboardData } from './dashboard';
import type { HouseholdWeek } from './dueSoon';
import type { SetupProgress } from './setupWizard';

export type FirstMonthItemId = 'setup' | 'paycheck' | 'income' | 'cards' | 'holdings';

export interface FirstMonthItem {
  id: FirstMonthItemId;
  title: string;
  detail: string;
  done: boolean;
  linkLabel: string;
  to: 'setup' | 'paychecks' | 'investment-income' | 'bills' | 'accounts';
}

export interface FirstMonthChecklist {
  /** "1 of 5 done" */
  doneText: string;
  items: FirstMonthItem[];
}

export function firstMonthChecklist(_facts: {
  progress: SetupProgress;
  data: DashboardData;
  week: Pick<HouseholdWeek, 'cards' | 'paychecks' | 'closedYms' | 'openLastMonth' | 'income'>;
}): FirstMonthChecklist | null {
  throw new Error('not implemented');
}

export function nothingRecorded(_data: DashboardData): { month: string } | null {
  throw new Error('not implemented');
}

export function caughtUpText(_today: string): string {
  throw new Error('not implemented');
}
