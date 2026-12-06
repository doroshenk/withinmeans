import type { DashboardData } from '@withinmeans/domain';

/** The call the Dashboard makes. */
export interface DashboardClient {
  dashboardPage: { query: (input: { year?: number }) => Promise<DashboardData> };
}
