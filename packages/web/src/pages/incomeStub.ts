import type { IncomeData } from '@withinmeans/domain';
import type { IncomeClient } from './investing/types';

const done = () => Promise.resolve({});

export const emptyIncome: IncomeData = {
  today: '2026-11-18',
  ym: '2026-11',
  status: 'open',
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
};

/** Test helper: the income calls of a client, for tests that are not about investment income. */
export const incomeStub: IncomeClient = {
  incomePage: { query: () => Promise.resolve(emptyIncome) },
  logOptionTrade: { mutate: done },
  expireOptionTrade: { mutate: done },
  closeOptionTrade: { mutate: done },
  rollOptionTrade: { mutate: done },
  assignOptionTrade: { mutate: () => Promise.resolve({ prompt: null }) },
  removeOptionTrade: { mutate: done },
  logDividend: { mutate: done },
  saveDividendWeek: { mutate: done },
  removeDividend: { mutate: done },
  addHolding: { mutate: () => Promise.resolve({ id: 'h1' }) },
  updateHolding: { mutate: done },
  checkOffMove: { mutate: done },
  applyMoveSuggestion: { mutate: done },
  uncheckMove: { mutate: done },
};
