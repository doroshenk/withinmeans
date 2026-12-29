import type { StartMonthData } from '@withinmeans/domain';

/** Test data: November 2026 waiting to be wrapped up (spec §10). */
export const startDecember: StartMonthData = {
  from: '2026-11',
  to: '2026-12',
  bills: [
    {
      id: 'b-water',
      name: 'Water & sewer',
      dueDate: '2026-11-18',
      amountCents: 6_800,
      kind: 'recurring',
    },
    {
      id: 'b-tires',
      name: 'Tire rotation',
      dueDate: '2026-11-24',
      amountCents: 6_000,
      kind: 'one_time',
    },
    {
      id: 'b-lawn',
      name: 'Lawn supplies',
      dueDate: '2026-11-21',
      amountCents: 4_500,
      kind: 'recurring',
    },
  ],
  paychecks: [
    { id: 'p-20', scheduleName: 'Main job', expectedDate: '2026-11-20', expectedCents: 322_500 },
  ],
  cardsMissing: ['Gas card'],
  weeksNotMoved: [3, 4],
  carryOut: {
    savings: 7_176,
    checking: 5_093,
    reinvest_weekly: 1_420,
    reinvest_monthly: 14_025,
    reinvest_quarterly: 0,
  },
  carryOutCents: 27_714,
  cardsCarried: [{ nickname: 'Everyday card', cents: 18_743 }],
  nextBills: [{ name: 'Water & sewer', dueDate: '2026-12-18', amountCents: 6_800 }],
  nextPaychecks: [
    {
      scheduleName: 'Main job',
      frequency: 'biweekly',
      expectedDate: '2026-12-04',
      expectedCents: 322_500,
    },
    {
      scheduleName: 'Main job',
      frequency: 'biweekly',
      expectedDate: '2026-12-18',
      expectedCents: 322_500,
    },
  ],
  splits: {
    options: {
      savings: 40,
      checking: 20,
      reinvest_weekly: 0,
      reinvest_monthly: 40,
      reinvest_quarterly: 0,
    },
    weekly: {
      savings: 25,
      checking: 25,
      reinvest_weekly: 25,
      reinvest_monthly: 25,
      reinvest_quarterly: 0,
    },
    monthly: {
      savings: 20,
      checking: 20,
      reinvest_weekly: 0,
      reinvest_monthly: 60,
      reinvest_quarterly: 0,
    },
    quarterly: {
      savings: 0,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 100,
    },
  },
};
