import type { StartMonthClient } from './startMonth/types';

/** Test helper: the Start flow's calls, for tests that are not about them. */
export const startMonthStub: StartMonthClient = {
  startMonthPage: { query: () => Promise.resolve({ today: '2026-11-18', start: null }) },
  startMonth: { mutate: () => Promise.reject(new Error('not used here')) },
};
