import type { BillsPageClient } from './bills/types';

const done = () => Promise.resolve({});

/** Test helper: the Bills page's calls, for tests that are not about them. */
export const billsPageStub: BillsPageClient = {
  billsPage: {
    query: () =>
      Promise.resolve({
        today: '2026-11-18',
        ym: '2026-11',
        status: 'open',
        unlocked: false,
        toStart: null,
        bills: [],
        categories: [],
        paychecks: [],
        otherIncome: [],
        cards: [],
        checkingMovedCents: 0,
        investmentIncomeCents: 0,
      }),
  },
  unlockMonth: { mutate: done },
  lockMonth: { mutate: done },
  addBill: { mutate: done },
  updateBill: { mutate: done },
  setBillPaid: { mutate: done },
  removeBill: { mutate: done },
  addCreditCard: { mutate: done },
  setCardStatementDay: { mutate: done },
  saveCardStatement: { mutate: done },
  markCardPaid: { mutate: done },
  unmarkCardPaid: { mutate: done },
};
