import { describe, expect, it } from 'vitest';
import type { MonthMoves } from './moneyMoves';
import { moneyMoves } from './moneyMoves';
import { investmentIncome } from './investmentIncome';
import {
  extraPaydayNotes,
  monthLockInput,
  monthToStart,
  movedBillDate,
  movedPaycheckDate,
  startMonthInput,
  startPreview,
  weeksNotMoved,
  wrapUpInput,
  wrapUpProgress,
  type StartedMonth,
  type StartMonthData,
} from './startMonth';

/** Test data: November 2026 waiting to be wrapped up (spec §10). */
const startDecember: StartMonthData = {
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

const open = (ym: string): StartedMonth => ({ ym, status: 'open', unlocked: false });
const closed = (ym: string): StartedMonth => ({ ym, status: 'closed', unlocked: false });
const unlocked = (ym: string): StartedMonth => ({ ym, status: 'open', unlocked: true });

describe('P4-06 monthToStart (spec §5.11)', () => {
  it('offers nothing before the Monday that begins the next month', () => {
    expect(monthToStart([open('2026-11')], '2026-11-18')).toBeNull();
    expect(monthToStart([open('2026-11')], '2026-11-29')).toBeNull();
  });

  it('offers December from Monday Nov 30', () => {
    expect(monthToStart([open('2026-11')], '2026-11-30')).toEqual({
      from: '2026-11',
      to: '2026-12',
    });
  });

  it('takes one month at a time when several were missed, oldest first', () => {
    expect(monthToStart([closed('2026-09'), open('2026-10')], '2026-12-07')).toEqual({
      from: '2026-10',
      to: '2026-11',
    });
  });

  it('still wraps up November when December was already opened', () => {
    expect(monthToStart([open('2026-12'), open('2026-11')], '2026-12-07')).toEqual({
      from: '2026-11',
      to: '2026-12',
    });
  });

  it('ignores an unlocked month whose next month is already closed', () => {
    const months = [open('2026-09'), closed('2026-10'), open('2026-11')];
    expect(monthToStart(months, '2026-11-18')).toBeNull();
  });

  it('P4-07: never offers an unlocked month, which is locked again rather than wrapped up', () => {
    expect(monthToStart([unlocked('2026-11'), open('2026-12')], '2026-12-07')).toBeNull();
    expect(monthToStart([unlocked('2026-11'), open('2026-12')], '2026-12-28')).toEqual({
      from: '2026-12',
      to: '2027-01',
    });
  });

  it('offers nothing with no month started', () => {
    expect(monthToStart([], '2026-12-07')).toBeNull();
  });
});

describe('P4-06 where a moved item lands', () => {
  it('a bill is dated the 1st, which belongs to the new month', () => {
    expect(movedBillDate('2026-12')).toBe('2026-12-01');
  });

  it('a paycheck is dated the new month’s first day, or the next day free for its schedule', () => {
    expect(movedPaycheckDate('2026-12', [])).toBe('2026-11-30');
    expect(movedPaycheckDate('2026-12', ['2026-11-30', '2026-12-01'])).toBe('2026-12-02');
  });
});

describe('P4-06 wrap-up progress', () => {
  it('counts the items with a choice', () => {
    expect(wrapUpProgress(['a', 'b', 'c', 'd'], new Set(['a', 'c', 'gone']))).toEqual({
      handled: 2,
      total: 4,
      pct: 50,
    });
  });

  it('is complete with nothing to handle', () => {
    expect(wrapUpProgress([], new Set())).toEqual({ handled: 0, total: 0, pct: 100 });
  });
});

describe('P4-06 weeks whose money moves are not entered', () => {
  const only = {
    savings: 100,
    checking: 0,
    reinvest_weekly: 0,
    reinvest_monthly: 0,
    reinvest_quarterly: 0,
  };
  const none = {
    savings: 0,
    checking: 0,
    reinvest_weekly: 0,
    reinvest_monthly: 0,
    reinvest_quarterly: 0,
  };
  const month = (done: (1 | 2 | 3 | 4)[], carryIn = none): MonthMoves =>
    moneyMoves({
      income: investmentIncome('2026-11', {
        trades: [],
        dividends: [{ date: '2026-11-17', amountCents: 1_000, incomeType: 'weekly' }],
      }),
      splits: { options: only, weekly: only, monthly: only, quarterly: only },
      carryIn,
      moves: done.map((week) => ({ week, bucket: 'savings', movedCents: 0 })),
    });

  it('lists the weeks with money available and not checked off', () => {
    expect(weeksNotMoved(month([]), '2026-11')).toEqual([3, 4]);
    expect(weeksNotMoved(month([3]), '2026-11')).toEqual([4]);
  });

  it('leaves out a week the month does not have', () => {
    expect(weeksNotMoved(month([1, 2, 3, 4], { ...none, savings: 5 }), '2026-11')).toEqual([]);
  });
});

describe('P4-06 the "3 paydays" note (spec §5.11)', () => {
  const pay = (scheduleName: string, frequency: string) => ({ scheduleName, frequency });

  it('names a biweekly paycheck that pays three times in the month', () => {
    const three = [1, 2, 3].map(() => pay('Main job', 'biweekly'));
    expect(extraPaydayNotes([...three, pay('Side', 'monthly')])).toEqual(['Main job: 3 paydays']);
  });

  it('says nothing about the usual two, or a weekly paycheck', () => {
    const two = [1, 2].map(() => pay('Main job', 'biweekly'));
    const weekly = [1, 2, 3, 4].map(() => pay('Tips', 'weekly'));
    expect(extraPaydayNotes([...two, ...weekly])).toEqual([]);
  });
});

describe('P4-06 the Start input', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const base = { from: '2026-11', bills: [], paychecks: [] };

  it('accepts each choice', () => {
    expect(
      startMonthInput.safeParse({
        from: '2026-11',
        bills: ['paid', 'move', 'drop'].map((choice) => ({ id, choice })),
        paychecks: [
          { id, choice: 'received', receivedCents: 322_500, receivedDate: '2026-11-20' },
          { id, choice: 'move' },
          { id, choice: 'drop' },
        ],
      }).success,
    ).toBe(true);
  });

  it.each([
    ['a month that is not one', { ...base, from: '2026-13' }],
    ['an id that is not one', { ...base, bills: [{ id: 'x', choice: 'paid' }] }],
    [
      'a received paycheck of $0',
      {
        ...base,
        paychecks: [{ id, choice: 'received', receivedCents: 0, receivedDate: '2026-11-20' }],
      },
    ],
    [
      'a received date that does not exist',
      {
        ...base,
        paychecks: [{ id, choice: 'received', receivedCents: 100, receivedDate: '2026-11-31' }],
      },
    ],
  ])('refuses %s', (_what, input) => {
    expect(startMonthInput.safeParse(input).success).toBe(false);
  });
});

describe('P4-06 the preview of the new month (spec §5.11 step 3)', () => {
  it('adds what moves, which is everything with no choice, to what is set up', () => {
    const preview = startPreview(startDecember, {
      'b-water': { choice: 'paid' },
      'b-lawn': { choice: 'drop' },
    });

    expect(preview.bills).toEqual([
      { name: 'Tire rotation', date: '2026-12-01', cents: 6_000, moved: true },
      { name: 'Water & sewer', date: '2026-12-18', cents: 6_800, moved: false },
    ]);
    expect(preview.billsCents).toBe(12_800);
    expect(preview.paychecks.map((p) => [p.date, p.moved])).toEqual([
      ['2026-11-30', true],
      ['2026-12-04', false],
      ['2026-12-18', false],
    ]);
    expect(preview.paychecksCents).toBe(967_500);
  });

  it('dates two moved paychecks of one job apart, as they are saved', () => {
    const earlier = {
      id: 'p-06',
      scheduleName: 'Main job',
      expectedDate: '2026-11-06',
      expectedCents: 322_500,
    };
    const data = { ...startDecember, paychecks: [earlier, ...startDecember.paychecks] };

    const moved = startPreview(data, {}).paychecks.filter((p) => p.moved);

    expect(moved.map((p) => p.date)).toEqual(['2026-11-30', '2026-12-01']);
  });

  it('does not move a bill that came to $0', () => {
    const data = {
      ...startDecember,
      bills: startDecember.bills.map((b) => ({ ...b, amountCents: 0 })),
    };

    expect(startPreview(data, {}).bills.filter((b) => b.moved)).toEqual([]);
  });

  it('leaves out a paycheck marked received', () => {
    const preview = startPreview(startDecember, {
      'p-20': { choice: 'received', receivedCents: 324_860, receivedDate: '2026-11-20' },
    });

    expect(preview.paychecks).toHaveLength(2);
  });
});

describe('P4-06 what Start sends', () => {
  it('sends what a received paycheck got and when', () => {
    const received = {
      choice: 'received' as const,
      receivedCents: 324_860,
      receivedDate: '2026-11-20',
    };

    expect(wrapUpInput(startDecember, { 'p-20': received }).paychecks).toEqual([
      { id: 'p-20', ...received },
    ]);
  });

  it('leaves out a choice that does not fit the item', () => {
    const sent = wrapUpInput(startDecember, {
      'b-water': { choice: 'received', receivedCents: 1, receivedDate: '2026-11-20' },
      'p-20': { choice: 'paid' },
    });

    expect([sent.bills, sent.paychecks]).toEqual([[], []]);
  });

  it('lists the choices made, bills and paychecks apart', () => {
    expect(
      wrapUpInput(startDecember, {
        'b-water': { choice: 'paid' },
        'p-20': { choice: 'drop' },
        gone: { choice: 'paid' },
      }),
    ).toEqual({
      from: '2026-11',
      bills: [{ id: 'b-water', choice: 'paid' }],
      paychecks: [{ id: 'p-20', choice: 'drop' }],
    });
  });
});

describe('P4-07 the Unlock and Lock input', () => {
  it('takes a "YYYY-MM" month', () => {
    expect(monthLockInput.safeParse({ ym: '2026-11' }).success).toBe(true);
    expect(monthLockInput.safeParse({ ym: '2026-13' }).success).toBe(false);
    expect(monthLockInput.safeParse({}).success).toBe(false);
  });
});
