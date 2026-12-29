import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { DashboardPage } from './DashboardPage';
import type { DashboardClient, WeekData } from './dashboard/types';
import { dashboard2026, dashboard2027 } from './dashboardFixture';
import { forecastStub } from './forecastStub';
import { emptyWeek, weekStub } from './weekStub';

const DUE: WeekData = {
  ...emptyWeek,
  bills: [
    {
      id: 'b1',
      name: 'Water & sewer',
      dueDate: '2026-11-18',
      amountCents: 6_800,
      kind: 'recurring',
      autopay: false,
    },
    {
      id: 'b2',
      name: 'Streaming',
      dueDate: '2026-11-20',
      amountCents: 3_600,
      kind: 'recurring',
      autopay: true,
    },
  ],
  cardPayments: [
    {
      cardId: 'c1',
      ym: '2026-11',
      name: 'Cash-back card',
      dueDate: '2026-11-22',
      plannedCents: 128_417,
      statementCents: 128_417,
    },
  ],
  cards: [{ cardId: 'gas', name: 'Gas card', statementDay: null, enteredYms: [] }],
  paychecks: [{ id: 'p1', name: 'Main job', expectedDate: '2026-11-20', expectedCents: 322_500 }],
};

function open(options: { week?: WeekData; role?: Role; fail?: boolean } = {}) {
  let week = options.week ?? DUE;
  const calls = { bill: vi.fn(), card: vi.fn(), pay: vi.fn(), navigate: vi.fn() };
  const done = () =>
    options.fail === true ? Promise.reject(new Error('boom')) : Promise.resolve({});
  const dashboard = vi.fn((input: { year?: number }) =>
    Promise.resolve(input.year === 2025 ? { ...dashboard2027, year: 2025 } : dashboard2026),
  );
  render(
    <RoleProvider role={options.role ?? 'owner'}>
      <DashboardPage
        client={{
          ...forecastStub,
          setupProgress: weekStub.setupProgress,
          dashboardPage: { query: dashboard },
          weekPage: { query: () => Promise.resolve(week) },
          setBillPaid: {
            mutate: async (input) => {
              calls.bill(input);
              await done();
              week = { ...week, bills: week.bills.filter((b) => b.id !== input.id) };
              return {};
            },
          },
          markCardPaid: {
            mutate: async (input) => {
              calls.card(input);
              await done();
              week = { ...week, cardPayments: [] };
              return {};
            },
          },
          markPaycheckReceived: {
            mutate: async (input) => {
              calls.pay(input);
              await done();
              week = { ...week, paychecks: [] };
              return {};
            },
          },
        }}
        onNavigate={calls.navigate}
      />
    </RoleProvider>,
  );
  return { calls, dashboard, user: userEvent.setup() };
}

const panel = () => screen.findByRole('region', { name: 'This week' });

describe('P4-05 This week on the dashboard (spec §5.13, §6.1)', () => {
  it('lists what is due, with the dates and how many need you', async () => {
    open();
    const week = await panel();

    expect(week).toHaveTextContent('Wed, Nov 18 – Wed, Nov 25 · 4 things need you');
    const rows = within(week).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Today');
    expect(rows[0]).toHaveTextContent('Water & sewer');
    expect(rows[0]).toHaveTextContent('$68.00');
    expect(rows.at(-1)).toHaveTextContent('Gas card statement');
  });

  it('says "Nothing due this week" when there is nothing', async () => {
    open({ week: emptyWeek });

    expect(await panel()).toHaveTextContent('Nothing due this week');
  });

  it('marks a bill paid, and reads the list and the year again', async () => {
    const { calls, dashboard, user } = open();
    const week = await panel();

    await user.click(within(week).getByRole('button', { name: 'Mark Water & sewer paid' }));

    expect(calls.bill).toHaveBeenCalledWith({ id: 'b1', paid: true });
    await waitFor(() => expect(week).not.toHaveTextContent('Water & sewer'));
    expect(dashboard).toHaveBeenCalledTimes(2);
  });

  it('marks a card payment paid at the planned amount', async () => {
    const { calls, user } = open();

    await user.click(
      within(await panel()).getByRole('button', { name: 'Mark Cash-back card payment paid' }),
    );

    expect(calls.card).toHaveBeenCalledWith({ cardId: 'c1', ym: '2026-11', paidCents: 128_417 });
  });

  it('marks a paycheck received, with the expected amount and today filled in', async () => {
    const { calls, user } = open();
    const week = await panel();

    await user.click(
      within(week).getByRole('button', { name: 'Mark Paycheck · Main job received' }),
    );
    const form = within(week).getByRole('form', { name: 'Mark received' });
    expect(within(form).getByLabelText('Amount received')).toHaveValue('3225.00');
    // Nov 20 is still to come, so the date starts at today.
    expect(within(form).getByLabelText('Date received')).toHaveValue('2026-11-18');
    await user.click(within(form).getByRole('button', { name: 'Confirm received' }));

    expect(calls.pay).toHaveBeenCalledWith({
      id: 'p1',
      receivedCents: 322_500,
      receivedDate: '2026-11-18',
    });
    await waitFor(() => expect(week).not.toHaveTextContent('Paycheck · Main job'));
  });

  it('closes the received form on Cancel', async () => {
    const { calls, user } = open();
    const week = await panel();

    await user.click(
      within(week).getByRole('button', { name: 'Mark Paycheck · Main job received' }),
    );
    await user.click(within(week).getByRole('button', { name: 'Cancel' }));

    expect(within(week).queryByRole('form')).not.toBeInTheDocument();
    expect(calls.pay).not.toHaveBeenCalled();
  });

  it('goes to the page where something can be entered', async () => {
    const { calls, user } = open();

    await user.click(
      within(await panel()).getByRole('button', { name: 'Enter balance for Gas card statement' }),
    );

    expect(calls.navigate).toHaveBeenCalledWith('bills');
  });

  it('opens the money moves', async () => {
    const week: WeekData = {
      ...emptyWeek,
      income: {
        ...emptyWeek.income,
        status: 'open',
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
          savings: 100,
          checking: 0,
          reinvest_weekly: 0,
          reinvest_monthly: 0,
          reinvest_quarterly: 0,
        },
      },
    };
    const { calls, user } = open({ week });

    await user.click(
      within(await panel()).getByRole('button', { name: 'Open Week 3 money moves' }),
    );

    // F-02: the moves are on Weekly allocation (was Investment income).
    expect(calls.navigate).toHaveBeenCalledWith('weekly-allocation');
  });

  it('says why when marking fails, and keeps the row', async () => {
    const { user } = open({ fail: true });
    const week = await panel();

    await user.click(within(week).getByRole('button', { name: 'Mark Water & sewer paid' }));

    expect(await within(week).findByRole('alert')).toBeInTheDocument();
    expect(week).toHaveTextContent('Water & sewer');
  });

  it('hides the marking and entering from a view-only member', async () => {
    open({ role: 'view' });
    const week = await panel();

    expect(week).toHaveTextContent('Water & sewer');
    expect(within(week).queryByRole('button')).not.toBeInTheDocument();
  });

  it('is only shown for the current year', async () => {
    const { user } = open();
    await panel();

    await user.click(screen.getByRole('button', { name: '2025' }));

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'This week' })).not.toBeInTheDocument(),
    );
  });
});

describe('P4-05 review findings', () => {
  const show = (client: Partial<DashboardClient>) =>
    render(
      <RoleProvider role="owner">
        <DashboardPage
          client={{
            ...forecastStub,
            ...weekStub,
            dashboardPage: { query: () => Promise.resolve(dashboard2026) },
            ...client,
          }}
        />
      </RoleProvider>,
    );

  it('does not say nothing is due before the forecast has answered', async () => {
    show({ forecastPage: { query: () => new Promise(() => {}) } });
    const week = await panel();

    expect(week).not.toHaveTextContent('Nothing due this week');
  });

  it('says so once the forecast has failed', async () => {
    show({ forecastPage: { query: () => Promise.reject(new Error('no')) } });
    const week = await panel();

    await waitFor(() => expect(week).toHaveTextContent('Nothing due this week'));
  });

  it('still refreshes after marking when the forecast cannot be read', async () => {
    let due: WeekData = DUE;
    show({
      forecastPage: { query: () => Promise.reject(new Error('no')) },
      weekPage: { query: () => Promise.resolve(due) },
      setBillPaid: {
        mutate: () => {
          due = emptyWeek;
          return Promise.resolve({});
        },
      },
    });
    const week = await panel();

    await userEvent.click(within(week).getByRole('button', { name: 'Mark Water & sewer paid' }));

    await waitFor(() => expect(week).toHaveTextContent('Nothing due this week'));
    expect(within(week).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the year picked while a mark was still saving', async () => {
    let finish = () => {};
    const dashboard = vi.fn((input: { year?: number }) =>
      Promise.resolve(input.year === 2025 ? { ...dashboard2027, year: 2025 } : dashboard2026),
    );
    show({
      dashboardPage: { query: dashboard },
      weekPage: { query: () => Promise.resolve(DUE) },
      setBillPaid: {
        mutate: () => new Promise<unknown>((resolve) => (finish = () => resolve({}))),
      },
    });
    const week = await panel();

    await userEvent.click(within(week).getByRole('button', { name: 'Mark Water & sewer paid' }));
    await userEvent.click(screen.getByRole('button', { name: '2025' }));
    await screen.findByRole('heading', { level: 1, name: 'Your 2025 at a glance' });
    finish();

    await waitFor(() => expect(dashboard).toHaveBeenCalledTimes(3));
    expect(
      screen.getByRole('heading', { level: 1, name: 'Your 2025 at a glance' }),
    ).toBeInTheDocument();
  });
});
