import { describe, expect, it } from 'vitest';
import {
  bankFlows,
  flowsSinceCents,
  gapChoice,
  gapEntryName,
  gapText,
  reconcile,
  type BankRecords,
} from './reconcile';

const BEFORE = '2026-11-15T09:00:00.000Z';
const SNAPSHOT = { date: '2026-11-15', recordedAt: '2026-11-15T12:00:00.000Z' };
const AFTER = '2026-11-16T09:00:00.000Z';
const TODAY = '2026-11-18';

const ACCOUNTS: BankRecords['accounts'] = [
  { id: 'cash', type: 'cash', isPrimaryChecking: false },
  { id: 'joint', type: 'checking', isPrimaryChecking: false },
  { id: 'checking', type: 'checking', isPrimaryChecking: true },
  { id: 'savings', type: 'savings', isPrimaryChecking: false },
  { id: 'savings2', type: 'savings', isPrimaryChecking: false },
];

const records = (change: Partial<BankRecords>): BankRecords => ({
  accounts: ACCOUNTS,
  paidBills: [],
  paidCards: [],
  paychecks: [],
  otherIncome: [],
  moves: [],
  ...change,
});

const since = (change: Partial<BankRecords>, accountId = 'checking') =>
  flowsSinceCents(bankFlows(records(change)), accountId, SNAPSHOT, TODAY);

describe('P4-03 recorded flows since the last balance (spec §5.8)', () => {
  it('Expected balance = last snapshot + recorded flows since', () => {
    const sinceCents = since({
      paidBills: [
        { amountCents: 11_000, recordedAt: AFTER },
        { amountCents: 999_999, recordedAt: BEFORE },
      ],
      paidCards: [{ amountCents: 3_200, recordedAt: AFTER }],
      paychecks: [
        { accountId: 'checking', amountCents: 5_000, date: '2026-11-17', recordedAt: AFTER },
      ],
    });

    expect(sinceCents).toBe(-9_200);
    expect(reconcile({ lastCents: 124_692, sinceCents, enteredCents: 114_012 })).toEqual({
      expectedCents: 115_492,
      gapCents: -1_480,
    });
  });

  it('takes bills and card payments from primary checking only', () => {
    const change = {
      paidBills: [{ amountCents: 100, recordedAt: AFTER }],
      paidCards: [{ amountCents: 20, recordedAt: AFTER }],
    };

    expect(since(change, 'checking')).toBe(-120);
    expect(since(change, 'joint')).toBe(0);
    expect(since(change, 'savings')).toBe(0);
  });

  it('puts a paycheck and one-time income in their own account, else primary checking', () => {
    const change: Partial<BankRecords> = {
      paychecks: [
        { accountId: 'joint', amountCents: 100, date: TODAY, recordedAt: AFTER },
        { accountId: null, amountCents: 7, date: TODAY, recordedAt: AFTER },
      ],
      otherIncome: [
        { accountId: 'cash', amountCents: 40, date: TODAY, recordedAt: AFTER },
        { accountId: null, amountCents: 3, date: TODAY, recordedAt: AFTER },
      ],
    };

    expect(since(change, 'joint')).toBe(100);
    expect(since(change, 'cash')).toBe(40);
    expect(since(change, 'checking')).toBe(10);
  });

  it('adds checking moves to primary checking and savings moves to the oldest savings', () => {
    const change: Partial<BankRecords> = {
      moves: [
        { bucket: 'checking', amountCents: 5_093, recordedAt: AFTER },
        { bucket: 'savings', amountCents: 800, recordedAt: AFTER },
        { bucket: 'savings', amountCents: 5, recordedAt: BEFORE },
      ],
    };

    expect(since(change, 'checking')).toBe(5_093);
    expect(since(change, 'savings')).toBe(800);
    expect(since(change, 'savings2')).toBe(0);
  });

  it('leaves out what has no account to go to', () => {
    const lone = records({
      accounts: [{ id: 'cash', type: 'cash', isPrimaryChecking: false }],
      paidBills: [{ amountCents: 1, recordedAt: AFTER }],
      paidCards: [{ amountCents: 1, recordedAt: AFTER }],
      paychecks: [{ accountId: null, amountCents: 1, date: TODAY, recordedAt: AFTER }],
      otherIncome: [{ accountId: null, amountCents: 1, date: TODAY, recordedAt: AFTER }],
      moves: [
        { bucket: 'checking', amountCents: 1, recordedAt: AFTER },
        { bucket: 'savings', amountCents: 1, recordedAt: AFTER },
      ],
    });

    expect(bankFlows(lone)).toEqual([]);
  });

  it('counts a dated entry on a later day, or the same day when saved after the balance', () => {
    const income = (date: string, recordedAt: string, amountCents: number) => ({
      accountId: 'checking',
      amountCents,
      date,
      recordedAt,
    });

    expect(
      since({
        otherIncome: [
          income('2026-11-14', AFTER, 1),
          income('2026-11-15', BEFORE, 2),
          income('2026-11-15', SNAPSHOT.recordedAt, 4),
          income('2026-11-15', AFTER, 8),
          income('2026-11-16', BEFORE, 16),
          income(TODAY, AFTER, 32),
          income('2026-11-19', AFTER, 64),
        ],
      }),
    ).toBe(8 + 16 + 32);
  });

  it('a paycheck with no saved time counts only from a later day', () => {
    const pay = (date: string, amountCents: number) => ({
      accountId: 'checking',
      amountCents,
      date,
      recordedAt: null,
    });

    expect(since({ paychecks: [pay('2026-11-15', 1), pay('2026-11-16', 2)] })).toBe(2);
  });
});

describe('P4-03 the gap and its choices (spec §5.8)', () => {
  it('A −$14.80 gap offers logging a one-time bill or accepting the new balance', () => {
    expect(gapChoice(-1_480, true)).toBe('bill');
    expect(gapText('Everyday checking', -1_480)).toBe(
      'Everyday checking has $14.80 less than what you logged explains.',
    );
  });

  it('offers one-time income for money that is extra, on any account', () => {
    expect(gapChoice(250, true)).toBe('income');
    expect(gapChoice(250, false)).toBe('income');
    expect(gapText('Savings', 250)).toBe('Savings has $2.50 more than what you logged explains.');
  });

  it('offers nothing to log with no gap, or money missing outside primary checking', () => {
    expect(gapChoice(0, true)).toBeNull();
    expect(gapChoice(-1, false)).toBeNull();
  });

  it('names the logged entry after the account', () => {
    expect(gapEntryName('Everyday checking')).toBe('Balance difference · Everyday checking');
  });
});
