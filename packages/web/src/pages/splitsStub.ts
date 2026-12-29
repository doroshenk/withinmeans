import type { AllocationClient } from './allocation/types';

const done = () => Promise.resolve({});

/** Test helper: the split calls of a client, for tests that are not about splits. */
export const splitsStub: AllocationClient = {
  allocationPage: {
    query: () =>
      Promise.resolve({
        currentYm: '2026-11',
        startYm: '2026-11',
        settings: [],
        income: { options: 0, weekly: 0, monthly: 0, quarterly: 0 },
      }),
  },
  saveSplits: { mutate: done },
  saveStartingSplits: { mutate: done },
};
