import type { DashboardClient, WeekClient, WeekData } from './dashboard/types';

/** Nothing recorded, so nothing is due. */
export const emptyWeek: WeekData = {
  today: '2026-11-18',
  bills: [],
  cardPayments: [],
  cards: [],
  openLastMonth: null,
  closedYms: [],
  paychecks: [],
  income: {
    today: '2026-11-18',
    ym: '2026-11',
    status: 'not-started',
    trades: [],
    payments: [],
    holdings: [],
    settings: [],
    carryIn: {
      savings: 0,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 0,
    },
    moves: [],
  },
  balances: [],
};

const done = () => Promise.resolve({});

/** Test helper: the This week calls of a client, for tests that are not about This week. */
export const weekStub: WeekClient & Pick<DashboardClient, 'setupProgress'> = {
  setupProgress: { query: () => Promise.resolve([]) },
  weekPage: { query: () => Promise.resolve(emptyWeek) },
  setBillPaid: { mutate: done },
  markCardPaid: { mutate: done },
  markPaycheckReceived: { mutate: done },
};
