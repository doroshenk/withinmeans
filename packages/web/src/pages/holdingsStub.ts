import type { BalancesClient, HoldingsClient } from './accounts/types';

const done = () => Promise.resolve({});

/** Test helper: the brokerage calls of a client, for tests that are not about holdings. */
export const holdingsStub: HoldingsClient & BalancesClient = {
  balancesPage: { query: () => Promise.resolve({ today: '2026-11-18', accounts: [] }) },
  updateBalance: { mutate: done },
  holdingsPage: {
    query: () => Promise.resolve({ today: '2026-11-18', holdings: [], cashCents: 0 }),
  },
  addHolding: { mutate: () => Promise.resolve({ id: 'h1' }) },
  updateHolding: { mutate: done },
  removeHolding: { mutate: done },
  recordShareTrade: { mutate: done },
  saveBrokerageCash: { mutate: done },
};
