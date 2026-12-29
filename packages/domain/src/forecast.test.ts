import { describe, expect, it } from 'vitest';
import {
  checkingForecast,
  forecastEnd,
  forecastNote,
  forecastVerdict,
  lateLabel,
  laterText,
  lowestText,
  nextPayday,
  plannedCheckingMove,
  weekForecastLine,
  type ForecastData,
} from './forecast';
import type { IncomeData } from './incomePage';

type Bill = ForecastData['bills'][number];

const bill = (
  name: string,
  dueDate: string,
  amountCents: number,
  more: Partial<Bill> = {},
): Bill => ({ name, dueDate, amountCents, kind: 'recurring', autopay: false, ...more });

const card = (name: string, dueDate: string, cents: number) => ({
  name,
  dueDate,
  plannedCents: cents,
  statementCents: cents,
});

const pay = (date: string) => ({
  kind: 'paycheck' as const,
  name: 'Main job',
  date,
  amountCents: 322_500,
});

/** design/Accounts.png, plus December's mortgage and first payday. */
const DATA: ForecastData = {
  today: '2026-11-18',
  balanceCents: 114_012,
  cushionCents: 100_000,
  bills: [
    bill('Streaming', '2026-11-28', 3_600, { autopay: true }),
    bill('Water & sewer', '2026-11-18', 6_800),
    bill('CD contribution · 1', '2026-11-20', 2_000, { autopay: true }),
    bill('CD contribution · 2', '2026-11-20', 2_000, { autopay: true }),
    bill('Lawn supplies', '2026-11-21', 4_500),
    bill('Tire rotation', '2026-11-24', 6_000, { kind: 'one_time' }),
    bill('HOA dues', '2026-11-25', 11_000),
    bill('Mortgage', '2026-12-01', 185_000, { autopay: true, preview: true }),
  ],
  cards: [card('Cash-back card', '2026-11-22', 128_417), card('Travel card', '2026-11-26', 96_840)],
  deposits: [pay('2026-11-20'), pay('2026-12-04')],
  move: { week: 3, date: '2026-11-21', amountCents: 5_093 },
  missingCards: ['Gas card'],
  nextCardsMissing: false,
};

const run = (data: Partial<ForecastData> = {}, options: { late?: boolean } = {}) => {
  const found = checkingForecast({ ...DATA, ...data }, options);
  if (found === null) throw new Error('no forecast');
  return found;
};

const quiet = {
  bills: [],
  cards: [],
  deposits: [],
  move: null,
  missingCards: [],
  nextCardsMissing: false,
};

describe('P4-04 the days covered (spec §5.8)', () => {
  it('runs to the end of the month, plus 2 weeks', () => {
    expect(forecastEnd('2026-11-18')).toBe('2026-12-13');
    expect(forecastEnd('2026-12-31')).toBe('2027-02-14');
    expect(forecastEnd('2027-02-01')).toBe('2027-03-14');
  });

  it('leaves out anything dated after that', () => {
    const { rows } = run({
      ...quiet,
      bills: [bill('Inside', '2026-12-13', 1_000), bill('Outside', '2026-12-14', 1_000)],
      cards: [card('Late card', '2026-12-14', 1_000)],
      deposits: [pay('2026-12-14')],
    });

    expect(rows.map((r) => r.name)).toEqual(['Inside']);
  });

  it('is nothing until checking has a balance', () => {
    expect(checkingForecast({ ...DATA, balanceCents: null })).toBeNull();
  });
});

describe('P4-04 the rows (design/Accounts.png)', () => {
  it('lists each deposit and payment in date order with the balance after it', () => {
    const rows = run().rows.filter((r) => r.date <= '2026-11-30');

    expect(rows.map((r) => [r.date, r.name, r.amountCents, r.balanceCents])).toEqual([
      ['2026-11-18', 'Water & sewer', -6_800, 107_212],
      ['2026-11-20', 'Paycheck · Main job', 322_500, 429_712],
      ['2026-11-20', 'CD contribution · 1', -2_000, 427_712],
      ['2026-11-20', 'CD contribution · 2', -2_000, 425_712],
      ['2026-11-21', 'Week 3 money move', 5_093, 430_805],
      ['2026-11-21', 'Lawn supplies', -4_500, 426_305],
      ['2026-11-22', 'Cash-back card', -128_417, 297_888],
      ['2026-11-24', 'Tire rotation', -6_000, 291_888],
      ['2026-11-25', 'HOA dues', -11_000, 280_888],
      ['2026-11-26', 'Travel card', -96_840, 184_048],
      ['2026-11-28', 'Streaming', -3_600, 180_448],
    ]);
  });

  it('says what each row is', () => {
    const details = Object.fromEntries(run().rows.map((r) => [r.name, r.detail]));

    expect(details).toMatchObject({
      'Water & sewer': 'Recurring bill · unpaid',
      Streaming: 'Recurring bill · autopay',
      'Tire rotation': 'One-time bill · unpaid',
      'Paycheck · Main job': 'Expected',
      'Week 3 money move': 'Planned transfer from investments',
      'Cash-back card': 'Planned payment · full balance',
    });
    const other = run({
      ...quiet,
      cards: [{ ...card('Store card', '2026-11-30', 38_743), plannedCents: 20_000 }],
      deposits: [{ kind: 'income', name: 'Refund', date: '2026-11-30', amountCents: 500 }],
    });
    expect(other.rows.map((r) => [r.name, r.detail])).toEqual([
      ['Refund', 'One-time income'],
      ['Store card', 'Planned payment'],
    ]);
  });

  it('counts an overdue bill or card payment today', () => {
    const { rows } = run({
      ...quiet,
      bills: [bill('Old bill', '2026-11-16', 1_000)],
      cards: [card('Old card', '2026-10-30', 2_000)],
    });

    expect(rows.map((r) => [r.date, r.name, r.detail])).toEqual([
      ['2026-11-18', 'Old bill', 'Recurring bill · overdue since Nov 16'],
      ['2026-11-18', 'Old card', 'Planned payment · overdue since Oct 30'],
    ]);
  });

  it('leaves out an overdue paycheck, a past preview bill and income already in the balance', () => {
    const { rows } = run({
      ...quiet,
      bills: [bill('Unstarted', '2026-11-02', 1_000, { preview: true })],
      deposits: [
        pay('2026-11-17'),
        { kind: 'income', name: 'Today', date: '2026-11-18', amountCents: 500 },
      ],
    });

    expect(rows).toEqual([]);
  });

  it('counts a paycheck still expected today', () => {
    expect(run({ ...quiet, deposits: [pay('2026-11-18')] }).rows).toHaveLength(1);
  });

  it('leaves out a card with nothing planned', () => {
    const { rows } = run({
      ...quiet,
      cards: [{ ...card('Zero', '2026-11-20', 5_000), plannedCents: 0 }],
    });

    expect(rows).toEqual([]);
  });

  it('draws each balance against the highest, with the cushion marked', () => {
    const forecast = run();

    expect(forecast.cushionPct).toBe(23);
    expect(forecast.startBarPct).toBe(26);
    expect(forecast.rows.find((r) => r.name === 'Week 3 money move')?.barPct).toBe(100);
    // Below zero draws nothing.
    expect(forecast.rows.find((r) => r.name === 'Mortgage')?.barPct).toBe(0);
  });

  it('draws nothing when there is neither money nor a cushion', () => {
    const forecast = run({ ...quiet, balanceCents: 0, cushionCents: 0 });

    expect([forecast.startBarPct, forecast.cushionPct]).toEqual([0, 0]);
  });
});

describe('P4-04 the lowest point and the cushion', () => {
  it('is $1,072.12 today, $72.12 above the $1,000 cushion', () => {
    const forecast = run();

    expect(forecast.month).toEqual({ cents: 107_212, date: '2026-11-18' });
    expect(lowestText(forecast.month, 100_000, '2026-11-18')).toBe(
      'Lowest $1,072.12 today · $72.12 above your $1,000 cushion',
    );
    expect(forecast.endCents).toBe(180_448);
    expect(forecastVerdict(forecast, DATA)).toEqual({
      tone: 'good',
      title: 'Yes — checking covers the rest of November',
      text: 'Lowest $1,072.12 today · $72.12 above your $1,000 cushion. Ends the month at $1,804.48.',
    });
  });

  it('warns, apart from the headline, when the 2 weeks after go below the cushion', () => {
    const { later } = run();

    expect(later).toEqual({ cents: -4_552, date: '2026-12-01' });
    expect(later && laterText(later)).toBe('Below your cushion on Tue, Dec 1: −$45.52');
    expect(run({ bills: [], cards: [] }).later).toBeNull();
  });

  it('says "below" when it dips under the cushion', () => {
    const data = { ...DATA, cushionCents: 150_050 };
    const forecast = run(data);

    expect(forecastVerdict(forecast, data)).toMatchObject({
      tone: 'low',
      title: 'Careful — checking dips below your cushion in November',
      text: 'Lowest $1,072.12 today · $428.38 below your $1,500.50 cushion. Ends the month at $1,804.48.',
    });
  });

  it('says "short" when checking goes below zero, and names the day', () => {
    const data = { ...DATA, bills: [bill('Roof', '2026-11-19', 200_000)], deposits: [] };
    const forecast = run(data);

    expect(forecastVerdict(forecast, data).tone).toBe('short');
    expect(forecastVerdict(forecast, data).title).toBe('No — checking runs short in November');
    expect(lowestText({ cents: -92_788, date: '2026-11-19' }, 100_000, '2026-11-18')).toBe(
      'Lowest −$927.88 on Thu, Nov 19 · $1,927.88 below your $1,000 cushion',
    );
  });

  it('counts a balance exactly at the cushion as covered', () => {
    const data = { ...DATA, ...quiet, balanceCents: 100_000 };

    expect(forecastVerdict(run(data), data)).toMatchObject({ tone: 'good' });
  });

  it('has a shorter line for the next 7 days', () => {
    const forecast = run();

    expect(forecast.week).toEqual({ cents: 107_212, date: '2026-11-18' });
    expect(weekForecastLine(forecast, DATA)).toEqual({
      tone: 'good',
      title: 'Checking covers the week',
      text: 'Lowest $1,072.12 today · $72.12 above your $1,000 cushion',
    });
    const dips = { ...DATA, ...quiet, bills: [bill('Seventh day', '2026-11-24', 20_000)] };
    expect(weekForecastLine(run(dips), dips).title).toBe(
      'Checking dips below your cushion this week',
    );
    const short = { ...DATA, ...quiet, bills: [bill('Big', '2026-11-24', 200_000)] };
    expect(weekForecastLine(run(short), short).title).toBe('Checking runs short this week');
    const after = { ...DATA, ...quiet, bills: [bill('Eighth day', '2026-11-25', 200_000)] };
    expect(weekForecastLine(run(after), after).tone).toBe('good');
  });
});

describe('P4-04 on the boundaries', () => {
  it('treats what is due today as due, not overdue', () => {
    const { rows } = run({
      ...quiet,
      bills: [bill('Preview today', '2026-11-18', 100, { preview: true })],
      cards: [card('Card today', '2026-11-18', 200)],
    });

    expect(rows.map((r) => r.detail)).toEqual([
      'Recurring bill · unpaid',
      'Planned payment · full balance',
    ]);
  });

  it('keeps the first of two equally low days', () => {
    const forecast = run({
      ...quiet,
      bills: [bill('Out', '2026-11-19', 500)],
      cards: [card('Zero', '2026-11-20', 0)],
      deposits: [{ kind: 'income', name: 'Back', date: '2026-11-20', amountCents: 500 }],
      move: { week: 3, date: '2026-11-21', amountCents: 1 },
    });

    expect(forecast.month).toEqual({ cents: 113_512, date: '2026-11-19' });
  });

  it('scales the bars to the cushion when it is the larger', () => {
    const forecast = run({ ...quiet, balanceCents: 50_000, cushionCents: 200_000 });

    expect([forecast.startBarPct, forecast.cushionPct]).toEqual([25, 100]);
  });

  it('counts the last day of the month as this month', () => {
    const forecast = run({ ...quiet, bills: [bill('Last day', '2026-11-29', 20_000)] });

    expect(forecast.month).toEqual({ cents: 94_012, date: '2026-11-29' });
    expect(forecast.endCents).toBe(94_012);
    expect(forecast.later).toBeNull();
  });

  it('does not warn about a later balance exactly at the cushion', () => {
    const data = { ...quiet, bills: [bill('Next month', '2026-12-01', 14_012)] };

    expect(run(data).later).toBeNull();
  });

  it('calls exactly $0 below the cushion, not short', () => {
    const data = { ...DATA, ...quiet, balanceCents: 0 };

    expect(forecastVerdict(run(data), data).tone).toBe('low');
  });

  it('takes a payday today as the next one', () => {
    expect(nextPayday({ ...DATA, deposits: [pay('2026-11-20'), pay('2026-11-18')] })).toBe(
      '2026-11-18',
    );
  });
});

describe('P4-04 what if a paycheck is late', () => {
  it('shifts only the next payday by 7 days', () => {
    const paydays = (late: boolean) =>
      run({}, { late })
        .rows.filter((r) => r.name === 'Paycheck · Main job')
        .map((r) => [r.date, r.detail]);

    expect(paydays(false)).toEqual([
      ['2026-11-20', 'Expected'],
      ['2026-12-04', 'Expected'],
    ]);
    expect(paydays(true)).toEqual([
      ['2026-11-27', 'Expected · a week late'],
      ['2026-12-04', 'Expected'],
    ]);
    const others = (late: boolean) =>
      run({}, { late })
        .rows.filter((r) => r.name !== 'Paycheck · Main job')
        .map((r) => [r.date, r.name, r.amountCents]);
    expect(others(true)).toEqual(others(false));
  });

  it('shows what that does to the lowest point', () => {
    expect(run({}, { late: true }).month).toEqual({ cents: -138_452, date: '2026-11-26' });
  });

  it('names the next payday, from the paychecks only', () => {
    expect(nextPayday(DATA)).toBe('2026-11-20');
    expect(nextPayday({ ...DATA, deposits: [pay('2026-12-04'), pay('2026-11-17')] })).toBe(
      '2026-12-04',
    );
    expect(
      nextPayday({
        ...DATA,
        deposits: [{ kind: 'income', name: 'Gift', date: '2026-11-19', amountCents: 1 }],
      }),
    ).toBeNull();
    expect(lateLabel('2026-11-20')).toBe('What if the Nov 20 paycheck is a week late?');
  });
});

describe('P4-04 the note under the table', () => {
  it('names the cards that are not counted', () => {
    expect(forecastNote(['Gas card'], '2026-11-18')).toBe(
      'The dark tick on each bar is your cushion. Gas card has no November balance yet, so it isn’t counted.',
    );
    expect(forecastNote(['Gas card', 'Store card'], '2026-11-18')).toBe(
      'The dark tick on each bar is your cushion. Gas card and Store card have no November balance yet, so they aren’t counted.',
    );
    expect(forecastNote([], '2026-11-18')).toBe('The dark tick on each bar is your cushion.');
  });
});

describe('P4-04 review findings', () => {
  const early = { ...pay('2026-11-20'), received: true };

  it('counts a received paycheck dated ahead, and never calls it late', () => {
    const data = { ...quiet, deposits: [early, pay('2026-12-04')] };

    expect(run(data, { late: true }).rows.map((r) => [r.date, r.detail])).toEqual([
      ['2026-11-20', 'Received'],
      ['2026-12-11', 'Expected · a week late'],
    ]);
    expect(nextPayday({ ...DATA, ...data })).toBe('2026-12-04');
  });

  it('leaves out a received paycheck dated today, which is in the balance', () => {
    const data = { ...quiet, deposits: [{ ...pay('2026-11-18'), received: true }] };

    expect(run(data).rows).toEqual([]);
  });

  it('says that next month’s card payments are not counted', () => {
    expect(forecastNote([], '2026-11-18', true)).toBe(
      'The dark tick on each bar is your cushion. Card payments in December without a balance yet aren’t counted.',
    );
  });
});

describe('P4-04 this week’s money for checking', () => {
  const income: IncomeData = {
    today: '2026-11-18',
    ym: '2026-11',
    status: 'open',
    trades: [],
    payments: [],
    holdings: [],
    settings: (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
      effectiveYm: '2026-01',
      incomeType,
      split: {
        savings: 25,
        checking: 25,
        reinvest_weekly: 25,
        reinvest_monthly: 25,
        reinvest_quarterly: 0,
      },
    })),
    carryIn: {
      savings: 0,
      checking: 5_093,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 0,
    },
    moves: [],
  };

  it('is the current week’s available checking money, on the week’s last day', () => {
    expect(plannedCheckingMove(income)).toEqual({
      week: 3,
      date: '2026-11-21',
      amountCents: 5_093,
    });
    expect(plannedCheckingMove({ ...income, today: '2026-11-25' })).toEqual({
      week: 4,
      date: '2026-11-29',
      amountCents: 5_093,
    });
  });

  it('is nothing once checked off, with nothing to move, or without an open month and splits', () => {
    const done = { week: 3 as const, bucket: 'checking' as const, movedCents: 1_000 };

    expect(plannedCheckingMove({ ...income, moves: [done] })).toBeNull();
    expect(
      plannedCheckingMove({ ...income, carryIn: { ...income.carryIn, checking: 0 } }),
    ).toBeNull();
    expect(plannedCheckingMove({ ...income, status: 'not-started' })).toBeNull();
    expect(plannedCheckingMove({ ...income, status: 'closed' })).toBeNull();
    expect(plannedCheckingMove({ ...income, settings: [] })).toBeNull();
  });
});
