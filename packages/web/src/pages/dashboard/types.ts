import type { DashboardData, HouseholdWeek } from '@withinmeans/domain';
import type { ForecastClient } from '../accounts/types';

/** The calls the Dashboard makes. */
export interface DashboardClient extends Pick<ForecastClient, 'forecastPage'>, WeekClient {
  dashboardPage: { query: (input: { year?: number }) => Promise<DashboardData> };
}

export type WeekData = Omit<HouseholdWeek, 'forecast'> & { today: string };

/** The This week calls: reading the list, and marking what is on it. */
export interface WeekClient {
  weekPage: { query: () => Promise<WeekData> };
  setBillPaid: { mutate: (input: { id: string; paid: boolean }) => Promise<unknown> };
  markCardPaid: {
    mutate: (input: { cardId: string; ym: string; paidCents: number }) => Promise<unknown>;
  };
  markPaycheckReceived: {
    mutate: (input: {
      id: string;
      receivedCents: number;
      receivedDate: string;
    }) => Promise<unknown>;
  };
}
