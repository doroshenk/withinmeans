import type {
  AccountsPageCalls,
  BalancesClient,
  ForecastClient,
  HoldingsClient,
} from './accounts/types';
import { forecastStub } from './forecastStub';

const done = () => Promise.resolve({});

/** Test helper: the brokerage calls of a client, for tests that are not about holdings. */
export const holdingsStub: HoldingsClient &
  BalancesClient &
  ForecastClient &
  Pick<AccountsPageCalls, 'accountsSummary'> = {
  ...forecastStub,
  accountsSummary: {
    query: () =>
      Promise.resolve({
        today: '2026-11-18',
        checkingCents: 0,
        savingsCents: 0,
        cashCents: null,
        brokerageCents: 0,
        holdingsCents: 0,
        brokerageCashCents: 0,
        savingsMovedCents: 0,
        owedCents: 0,
        statementCount: 0,
        missingCards: [],
        netCents: 0,
      }),
  },
  balancesPage: {
    query: () => Promise.resolve({ today: '2026-11-18', accounts: [], categories: [] }),
  },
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
