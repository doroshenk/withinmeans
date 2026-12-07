import type { DashboardData } from '@withinmeans/domain';
import type { ForecastClient } from '../accounts/types';

/** The calls the Dashboard makes. */
export interface DashboardClient extends Pick<ForecastClient, 'forecastPage'> {
  dashboardPage: { query: (input: { year?: number }) => Promise<DashboardData> };
}
