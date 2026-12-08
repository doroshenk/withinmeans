import type { DashboardData } from '@withinmeans/domain';
import type { DashboardClient } from './dashboard/types';
import { forecastStub } from './forecastStub';
import { weekStub } from './weekStub';
import type { YearReviewClient } from './yearReview/types';
import { yearReview2026 } from './yearReviewFixture';

export const emptyDashboard: DashboardData = {
  toStart: null,
  today: '2026-11-18',
  year: 2026,
  months: Array.from({ length: 12 }, (_, i) => ({
    ym: `2026-${String(i + 1).padStart(2, '0')}`,
    status: 'not-started' as const,
    bills: [],
    paychecks: [],
    otherIncome: [],
    cards: [],
    checkingMovedCents: 0,
  })),
  trades: [],
  payments: [],
  settings: [],
};

/** Test helper: the Dashboard call of a client, for tests that are not about the Dashboard. */
export const dashboardStub: DashboardClient & YearReviewClient = {
  ...weekStub,
  forecastPage: forecastStub.forecastPage,
  dashboardPage: { query: () => Promise.resolve(emptyDashboard) },
  yearReviewPage: { query: () => Promise.resolve(yearReview2026) },
};
