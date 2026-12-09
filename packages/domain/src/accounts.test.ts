import { describe, expect, it } from 'vitest';
import {
  accountDraftError,
  addAccountInput,
  balanceDateError,
  balanceDayError,
  balanceDraftError,
  setupBalanceDays,
  earliestSetupBalanceDate,
  setupBalanceDateError,
  lastBalanceText,
  MAX_BALANCE_CENTS,
  updateBalanceInput,
  dollarText,
  parseDollars,
  setCushionInput,
  setupAccountsError,
} from './accounts';

describe('P1-10 parseDollars', () => {
  it.each([
    ['1000', 100_000],
    ['1,234.56', 123_456],
    ['$900', 90_000],
    ['  72.1 ', 7_210],
    ['0', 0],
    ['-14.80', -1_480],
    ['−14.80', -1_480],
    ['.5', 50],
  ])('reads %s as %d cents', (text, cents) => {
    expect(parseDollars(text)).toBe(cents);
  });

  it.each(['', '   ', 'abc', '12.345', '1.2.3', '$', '--5', '1e3'])('rejects %j', (text) => {
    expect(parseDollars(text)).toBeUndefined();
  });
});

describe('P1-10 dollarText', () => {
  it.each([
    [100_000, '1000.00'],
    [123_456, '1234.56'],
    [5, '0.05'],
    [0, '0.00'],
    [-1_480, '-14.80'],
    [-5, '-0.05'],
  ])('shows %d cents as %s', (cents, text) => {
    expect(dollarText(cents)).toBe(text);
  });

  it('round-trips through parseDollars', () => {
    for (const cents of [0, 7, 100, 123_456, -1_480]) {
      expect(parseDollars(dollarText(cents))).toBe(cents);
    }
  });
});

describe('P1-10 account checks', () => {
  it('every account needs a name', () => {
    expect(accountDraftError({ name: '  ', type: 'checking', balanceText: '10' })).toBe(
      'Give the account a name.',
    );
  });

  it('every account needs a balance (0 counts, blank does not)', () => {
    expect(accountDraftError({ name: 'Joint', type: 'checking', balanceText: '' })).toBe(
      'Enter the balance today.',
    );
    expect(accountDraftError({ name: 'Joint', type: 'checking', balanceText: 'lots' })).toBe(
      'Enter the balance today.',
    );
    expect(
      accountDraftError({ name: 'Joint', type: 'checking', balanceText: '0' }),
    ).toBeUndefined();
  });

  it('at least one account is required', () => {
    expect(setupAccountsError(0)).toBe('Add at least one account.');
    expect(setupAccountsError(1)).toBeUndefined();
  });
});

describe('P1-10 inputs', () => {
  it('addAccountInput needs a name and a whole-cent balance', () => {
    const ok = { name: ' Joint ', type: 'checking', balanceCents: 100_000 };
    expect(addAccountInput.parse(ok).name).toBe('Joint');
    expect(addAccountInput.safeParse({ ...ok, name: ' ' }).success).toBe(false);
    expect(addAccountInput.safeParse({ ...ok, balanceCents: undefined }).success).toBe(false);
    expect(addAccountInput.safeParse({ ...ok, balanceCents: 1.5 }).success).toBe(false);
    expect(addAccountInput.safeParse({ ...ok, type: 'brokerage' }).success).toBe(false);
  });

  it('the cushion is whole cents, not negative', () => {
    expect(setCushionInput.safeParse({ cushionCents: 100_000 }).success).toBe(true);
    expect(setCushionInput.safeParse({ cushionCents: -1 }).success).toBe(false);
    expect(setCushionInput.safeParse({ cushionCents: 0.5 }).success).toBe(false);
  });
});

describe('P3-11 updating a balance (spec §5.8)', () => {
  const draft = { accountId: 'a1', balanceText: '1,140.12', date: '2026-11-18' };

  it('accepts a balance as of today or any day since the last one', () => {
    expect(balanceDraftError(draft, '2026-11-18', '2026-11-15')).toBeUndefined();
    expect(
      balanceDraftError({ ...draft, date: '2026-11-15' }, '2026-11-18', '2026-11-15'),
    ).toBeUndefined();
    expect(
      balanceDraftError({ ...draft, balanceText: '-14.80' }, '2026-11-18', null),
    ).toBeUndefined();
  });

  it.each([
    [{ accountId: '' }, 'Pick an account.'],
    [{ balanceText: '' }, 'Enter the balance.'],
    [{ balanceText: 'lots' }, 'Enter the balance.'],
    [{ balanceText: '1000000000.01' }, 'Enter a balance of $1,000,000,000 or less.'],
    [{ balanceText: '-1000000000.01' }, 'Enter a balance of $1,000,000,000 or less.'],
    [{ date: '' }, 'Pick the date of the balance.'],
    [{ date: '2026-11-19' }, 'That day hasn’t come yet.'],
    [{ date: '2026-11-14' }, 'Pick Sun, Nov 15 or later: a newer balance is already entered.'],
  ])('refuses %o', (change, message) => {
    expect(balanceDraftError({ ...draft, ...change }, '2026-11-18', '2026-11-15')).toBe(message);
  });

  it('checks a date on its own, for the API', () => {
    expect(balanceDateError('2026-11-18', '2026-11-18', null)).toBeUndefined();
    expect(balanceDateError('2026-11-19', '2026-11-18', null)).toBe('That day hasn’t come yet.');
  });

  it('says what was entered last', () => {
    expect(lastBalanceText(124_692, '2026-11-15')).toBe('Last entered Sun, Nov 15: $1,246.92');
    expect(lastBalanceText(null, null)).toBe('No balance entered yet.');
  });

  it('takes an account, a real date and whole cents', () => {
    const ok = {
      accountId: '11111111-1111-4111-8111-111111111111',
      date: '2026-11-18',
      balanceCents: -1_480,
    };
    expect(updateBalanceInput.parse(ok)).toEqual(ok);
    for (const bad of [
      { accountId: 'a1' },
      { date: '2026-11-31' },
      { balanceCents: 1.5 },
      { balanceCents: MAX_BALANCE_CENTS + 1 },
      { balanceCents: -MAX_BALANCE_CENTS - 1 },
    ]) {
      expect(updateBalanceInput.safeParse({ ...ok, ...bad }).success).toBe(false);
    }
  });
});

describe('F-01: a setup balance has an "as of" date', () => {
  const today = '2026-11-18';

  it('can go back to the first day of the first month (ADR 0018: December starts Mon, Nov 30)', () => {
    expect(earliestSetupBalanceDate('2026-11')).toBe('2026-11-01');
    expect(earliestSetupBalanceDate('2026-12')).toBe('2026-11-30');
  });

  it('accepts any day from that first day through today', () => {
    expect(setupBalanceDateError('2026-11-01', today, '2026-11')).toBeUndefined();
    expect(setupBalanceDateError(today, today, '2026-11')).toBeUndefined();
  });

  it('refuses a day before the first month, or after today', () => {
    expect(setupBalanceDateError('2026-10-31', today, '2026-11')).toBe(
      'Pick Sun, Nov 1 or later: your first month starts then.',
    );
    expect(setupBalanceDateError('2026-11-19', today, '2026-11')).toBe('That day hasn’t come yet.');
  });

  it('names the day when the balance is missing for a day other than today', () => {
    const draft = { name: 'Joint', type: 'checking' as const, balanceText: '' };

    expect(accountDraftError({ ...draft, asOf: today, today })).toBe('Enter the balance today.');
    expect(accountDraftError({ ...draft, today })).toBe('Enter the balance today.');
    // A cleared date field: no throw, the plain message (PR #197 review).
    expect(accountDraftError({ ...draft, asOf: '', today })).toBe('Enter the balance.');
    expect(accountDraftError({ ...draft, asOf: 'Nov 1', today })).toBe('Enter the balance.');
    expect(accountDraftError({ ...draft, asOf: '2026-11-01', today })).toBe(
      'Enter the balance on Sun, Nov 1.',
    );
  });

  it('the API input takes an optional date, which must be a real date', () => {
    const base = { name: 'Joint', type: 'checking', balanceCents: 1 };

    expect(addAccountInput.parse({ ...base, asOf: '2026-11-01' }).asOf).toBe('2026-11-01');
    expect(addAccountInput.parse(base).asOf).toBeUndefined();
    expect(addAccountInput.safeParse({ ...base, asOf: 'Nov 1' }).success).toBe(false);
  });

  it('a household starting next month can still enter today’s balance, and nothing earlier', () => {
    expect(setupBalanceDays('2026-12', today)).toEqual({ today, earliest: today });
    expect(setupBalanceDays('2026-11', today)).toEqual({ today, earliest: '2026-11-01' });
    expect(setupBalanceDateError(today, today, '2026-12')).toBeUndefined();
    expect(setupBalanceDateError('2026-11-17', today, '2026-12')).toBe(
      'Use today’s balance: earlier days come before your first month.',
    );
  });

  it('checks a day against the days the API gave', () => {
    const days = { today, earliest: '2026-11-01' };

    expect(balanceDayError('2026-11-01', days)).toBeUndefined();
    expect(balanceDayError('2026-10-31', days)).toBe(
      'Pick Sun, Nov 1 or later: your first month starts then.',
    );
    expect(balanceDayError('2026-11-19', days)).toBe('That day hasn’t come yet.');
    expect(balanceDayError('', days)).toBe('Pick the day of the balance.');
  });
});
