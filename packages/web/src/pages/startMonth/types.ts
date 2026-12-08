import type { MonthToStart, StartMonthData, StartMonthInput } from '@withinmeans/domain';

/** The calls the Start flow makes. */
export interface StartMonthClient {
  startMonthPage: { query: () => Promise<{ today: string; start: StartMonthData | null }> };
  startMonth: { mutate: (input: StartMonthInput) => Promise<MonthToStart> };
}
