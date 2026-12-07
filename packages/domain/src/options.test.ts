import { describe, expect, it } from 'vitest';
import {
  assignOptionTradeInput,
  closeOptionTradeInput,
  expireOptionTradeInput,
  logOptionTradeInput,
  MAX_OPTION_CENTS,
  MAX_OPTION_CONTRACTS,
  optionActionError,
  optionsIncomeByWeek,
  optionTermsError,
  recordSharesPrompt,
  removeOptionTradeInput,
  rollOptionTradeInput,
  type OptionTradeItem,
} from './options';

const TODAY = '2026-11-18';
const ID = '11111111-1111-4111-8111-111111111111';

const amd = (over: Partial<OptionTradeItem> = {}): OptionTradeItem => ({
  id: ID,
  ticker: 'AMD',
  kind: 'put',
  strikeCents: 22_000,
  expiration: '2026-11-21',
  contracts: 1,
  openDate: '2026-11-10',
  premiumCents: 24_600,
  status: 'open',
  closeDate: null,
  closeCostCents: null,
  rolledFromId: null,
  ...over,
});

describe('P3-02 options income by week', () => {
  it('T14: AMD put opened Nov 10 and bought back Nov 18 → week 2 +$246, week 3 −$96', () => {
    const closed = amd({ status: 'closed', closeDate: TODAY, closeCostCents: 9_600 });

    expect(optionsIncomeByWeek([closed], '2026-11')).toEqual({
      1: 0,
      2: 24_600,
      3: -9_600,
      4: 0,
      5: 0,
    });
  });

  it('Rolling: the old cost counts in the roll week, the new premium in its own open week', () => {
    const old = amd({ status: 'rolled', closeDate: TODAY, closeCostCents: 9_600 });
    const next = amd({ id: 'next', openDate: TODAY, premiumCents: 30_000, rolledFromId: ID });

    expect(optionsIncomeByWeek([old, next], '2026-11')).toEqual({
      1: 0,
      2: 24_600,
      3: 20_400,
      4: 0,
      5: 0,
    });
  });

  it('counts a premium and a buy-back each in the month of its own date', () => {
    const trade = amd({
      openDate: '2026-10-30',
      status: 'closed',
      closeDate: '2026-11-02',
      closeCostCents: 5_000,
    });

    expect(optionsIncomeByWeek([trade], '2026-10')).toEqual({ 1: 0, 2: 0, 3: 0, 4: 24_600, 5: 0 });
    expect(optionsIncomeByWeek([trade], '2026-11')).toEqual({ 1: -5_000, 2: 0, 3: 0, 4: 0, 5: 0 });
    expect(optionsIncomeByWeek([trade], '2026-12')).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  });

  it('adds up trades in the same week, and expired or assigned ones cost nothing', () => {
    const trades = [
      amd({ status: 'expired', closeDate: '2026-11-21' }),
      amd({
        id: 'b',
        openDate: '2026-11-14',
        premiumCents: 18_400,
        status: 'assigned',
        closeDate: TODAY,
      }),
    ];

    expect(optionsIncomeByWeek(trades, '2026-11')).toEqual({ 1: 0, 2: 43_000, 3: 0, 4: 0, 5: 0 });
  });
});

describe('P3-02 options lifecycle rules', () => {
  it.each(['closed', 'rolled', 'assigned'] as const)(
    '%s: an open trade, on or after it opened',
    (action) => {
      expect(optionActionError(amd(), { action, date: '2026-11-10' })).toBeUndefined();
      expect(optionActionError(amd(), { action, date: '2026-11-09' })).toBe(
        'The date can’t be before the trade was opened (Nov 10).',
      );
    },
  );

  it('expired: only on or after the expiration day', () => {
    expect(optionActionError(amd(), { action: 'expired', today: '2026-11-20' })).toBe(
      'This trade doesn’t expire until Nov 21.',
    );
    expect(optionActionError(amd(), { action: 'expired', today: '2026-11-21' })).toBeUndefined();
    expect(optionActionError(amd(), { action: 'expired', today: '2026-11-22' })).toBeUndefined();
  });

  it.each(['expired', 'closed', 'rolled', 'assigned'] as const)(
    'a %s trade takes no further action',
    (status) => {
      expect(optionActionError(amd({ status }), { action: 'closed', date: TODAY })).toBe(
        'This trade is already closed out.',
      );
      expect(optionActionError(amd({ status }), { action: 'expired', today: '2026-12-01' })).toBe(
        'This trade is already closed out.',
      );
    },
  );

  it('a trade can’t expire before it opens', () => {
    expect(optionTermsError({ openDate: TODAY, expiration: TODAY })).toBeUndefined();
    expect(optionTermsError({ openDate: TODAY, expiration: '2026-11-17' })).toBe(
      'The expiration can’t be before the trade is opened.',
    );
  });
});

describe('P3-02 record the shares', () => {
  it('T15: an assigned put prompts for the buy of 100 shares a contract at the strike', () => {
    const assigned = amd({ status: 'assigned', closeDate: TODAY, contracts: 2 });

    expect(recordSharesPrompt(assigned)).toEqual({
      ticker: 'AMD',
      side: 'buy',
      sharesMicro: 200_000_000,
      priceCents: 22_000,
      date: TODAY,
      text: 'AMD put assigned Nov 18: record the buy of 200 shares at $220.00.',
    });
  });

  it('an assigned call prompts for the sale', () => {
    const assigned = amd({ kind: 'call', status: 'assigned', closeDate: TODAY });

    expect(recordSharesPrompt(assigned)).toMatchObject({
      side: 'sell',
      sharesMicro: 100_000_000,
      text: 'AMD call assigned Nov 18: record the sale of 100 shares at $220.00.',
    });
  });

  it('there is nothing to record unless the trade was assigned', () => {
    expect(recordSharesPrompt(amd())).toBeNull();
    expect(recordSharesPrompt(amd({ status: 'expired', closeDate: '2026-11-21' }))).toBeNull();
    expect(recordSharesPrompt(amd({ status: 'assigned' }))).toBeNull();
  });
});

describe('P3-02 option inputs', () => {
  const log = {
    ticker: ' amd ',
    kind: 'put',
    strikeCents: 22_000,
    expiration: '2026-11-21',
    contracts: 1,
    openDate: '2026-11-10',
    premiumCents: 24_600,
  };

  it('stores the ticker upper case', () => {
    expect(logOptionTradeInput.parse(log)).toEqual({ ...log, ticker: 'AMD' });
  });

  it.each([
    { ticker: 'TOOLONGX' },
    { kind: 'straddle' },
    { strikeCents: 0 },
    { strikeCents: 100_000_001 },
    { contracts: 0 },
    { contracts: 1.5 },
    { contracts: MAX_OPTION_CONTRACTS + 1 },
    { premiumCents: 0 },
    { premiumCents: 1.5 },
    { premiumCents: MAX_OPTION_CENTS + 1 },
    { openDate: '2026-02-30' },
    { expiration: '2026-11-09' },
  ])('refuses %o', (over) => {
    expect(logOptionTradeInput.safeParse({ ...log, ...over }).success).toBe(false);
  });

  it('closing takes a date and a cost of $0 or more', () => {
    expect(closeOptionTradeInput.parse({ id: ID, date: TODAY, costCents: 0 })).toEqual({
      id: ID,
      date: TODAY,
      costCents: 0,
    });
    expect(closeOptionTradeInput.safeParse({ id: ID, date: TODAY, costCents: -1 }).success).toBe(
      false,
    );
  });

  it('rolling takes the cost to close and the new trade’s terms', () => {
    const roll = {
      id: ID,
      date: TODAY,
      costCents: 9_600,
      strikeCents: 21_000,
      expiration: '2026-12-18',
      contracts: 1,
      premiumCents: 30_000,
    };

    expect(rollOptionTradeInput.parse(roll)).toEqual(roll);
    expect(rollOptionTradeInput.safeParse({ ...roll, expiration: '2026-11-17' }).success).toBe(
      false,
    );
    expect(rollOptionTradeInput.safeParse({ ...roll, premiumCents: 0 }).success).toBe(false);
  });

  it('expiring and removing take the trade; assigning takes its date too', () => {
    expect(expireOptionTradeInput.parse({ id: ID })).toEqual({ id: ID });
    expect(removeOptionTradeInput.parse({ id: ID })).toEqual({ id: ID });
    expect(assignOptionTradeInput.parse({ id: ID, date: TODAY })).toEqual({ id: ID, date: TODAY });
    expect(assignOptionTradeInput.safeParse({ id: ID }).success).toBe(false);
  });
});
