import type { ForecastData } from '@withinmeans/domain';
import type { ForecastClient } from './accounts/types';

/** No checking balance yet, so there is no forecast. */
export const noForecast: ForecastData = {
  today: '2026-11-18',
  balanceCents: null,
  cushionCents: 100_000,
  bills: [],
  cards: [],
  deposits: [],
  move: null,
  missingCards: [],
  nextCardsMissing: false,
};

/** Spec §10: lowest today, with December's mortgage coming before December's first payday. */
export const seededForecast: ForecastData = {
  ...noForecast,
  balanceCents: 114_012,
  bills: [
    {
      name: 'Water & sewer',
      dueDate: '2026-11-18',
      amountCents: 6_800,
      kind: 'recurring',
      autopay: false,
    },
    {
      name: 'Mortgage',
      dueDate: '2026-12-01',
      amountCents: 500_000,
      kind: 'recurring',
      autopay: true,
      preview: true,
    },
  ],
  deposits: [{ kind: 'paycheck', name: 'Main job', date: '2026-11-20', amountCents: 322_500 }],
  missingCards: ['Gas card'],
};

/** Test helper: the forecast calls of a client, for tests that are not about the forecast. */
export const forecastStub: ForecastClient = {
  forecastPage: { query: () => Promise.resolve(noForecast) },
  setCushion: { mutate: () => Promise.resolve({}) },
};
