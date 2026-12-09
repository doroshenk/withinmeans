import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { DashboardPage } from './DashboardPage';
import type { WeekData } from './dashboard/types';
import { dashboard2026 } from './dashboardFixture';
import { seededForecast } from './forecastStub';
import { novemberIncome } from './incomeFixture';
import { emptyWeek, weekStub } from './weekStub';

/** jsdom has no layout: fake matchMedia so the max-width query answers for this width. */
function setWidth(px: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return {
      matches: max ? px <= Number(max[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
}
afterEach(() => vi.unstubAllGlobals());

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
  ],
  paychecks: [{ id: 'p1', name: 'Main job', expectedDate: '2026-11-20', expectedCents: 322_500 }],
};

function open(options: { width?: number; role?: Role; data?: typeof dashboard2026 } = {}) {
  setWidth(options.width ?? 390);
  let week = DUE;
  const calls = { bill: vi.fn(), pay: vi.fn() };
  render(
    <RoleProvider role={options.role ?? 'owner'}>
      <DashboardPage
        name="Sam"
        client={{
          ...weekStub,
          forecastPage: { query: () => Promise.resolve(seededForecast) },
          dashboardPage: { query: () => Promise.resolve(options.data ?? dashboard2026) },
          weekPage: { query: () => Promise.resolve(week) },
          setBillPaid: {
            mutate: (input) => {
              calls.bill(input);
              week = { ...week, bills: [] };
              return Promise.resolve({});
            },
          },
          markPaycheckReceived: {
            mutate: (input) => {
              calls.pay(input);
              week = { ...week, paychecks: [] };
              return Promise.resolve({});
            },
          },
        }}
      />
    </RoleProvider>,
  );
  return { calls, user: userEvent.setup() };
}

const verdict = () => screen.findByRole('region', { name: 'Month verdict' });
const thisWeek = () => screen.findByRole('region', { name: 'This week' });

describe('P6-01 phone Home (spec §6.15)', () => {
  it('greets with the date and name', async () => {
    open();

    expect(await screen.findByRole('heading', { level: 1, name: 'Hi, Sam' })).toBeInTheDocument();
    expect(screen.getByText('Wed, Nov 18')).toBeInTheDocument();
  });

  it('T8: shows the month verdict with in, out, kept and the spent bar', async () => {
    open();
    const card = await verdict();

    expect(card).toHaveTextContent('November so far');
    expect(card).toHaveTextContent('On track — 76% of your spending money is spent');
    expect(card).toHaveTextContent('In$7,389');
    expect(card).toHaveTextContent('Out$5,640');
    expect(card).toHaveTextContent('Kept$1,750');
    expect(within(card).getByRole('progressbar', { name: 'Spent' })).toHaveAttribute(
      'aria-valuenow',
      '76',
    );
  });

  it('puts the verdict, the forecast line and This week in that order', async () => {
    open();
    const week = await thisWeek();
    const card = await verdict();
    const line = await screen.findByRole('region', { name: 'Checking forecast' });

    expect(card.compareDocumentPosition(line)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(line.compareDocumentPosition(week)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(week).toHaveTextContent('3 need you');
  });

  it('marks a bill paid from the row', async () => {
    const { calls, user } = open();
    const week = await thisWeek();

    const paid = within(week).getByRole('button', { name: 'Mark Water & sewer paid' });
    expect(paid).toHaveTextContent(/^Paid$/);
    await user.click(paid);

    expect(calls.bill).toHaveBeenCalledWith({ id: 'b1', paid: true });
    await waitFor(() => expect(week).not.toHaveTextContent('Water & sewer'));
  });

  it('marks a paycheck received from the row', async () => {
    const { calls, user } = open();
    const week = await thisWeek();

    const received = within(week).getByRole('button', {
      name: 'Mark Paycheck · Main job received',
    });
    expect(received).toHaveTextContent(/^Received$/);
    await user.click(received);
    await user.click(within(week).getByRole('button', { name: 'Confirm received' }));

    expect(calls.pay).toHaveBeenCalledWith({
      id: 'p1',
      receivedCents: 322_500,
      receivedDate: '2026-11-18',
    });
  });

  it('keeps the year view behind "See the whole year"', async () => {
    const { user } = open();
    await verdict();
    expect(screen.queryByRole('region', { name: 'Year tiles' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'See the whole year' }));

    expect(screen.getByRole('region', { name: 'Year tiles' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Year' })).toBeInTheDocument();
  });

  it('says so when this month is not started, with no figures', async () => {
    open({
      data: {
        ...dashboard2026,
        today: '2026-12-08',
      },
    });
    const card = await verdict();

    expect(card).toHaveTextContent('December isn’t started yet');
    expect(card).not.toHaveTextContent('Kept');
    expect(within(card).queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('keeps This week when no month of the year is started', async () => {
    open({
      data: {
        ...dashboard2026,
        months: dashboard2026.months.map((m) => ({ ...m, status: 'not-started' as const })),
      },
    });

    expect(await verdict()).toHaveTextContent('November isn’t started yet');
    expect(await thisWeek()).toHaveTextContent('Water & sewer');
  });

  it('keeps the dashboard as it was at desktop width', async () => {
    open({ width: 1440 });

    expect(await screen.findByRole('region', { name: 'Year tiles' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Month verdict' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'See the whole year' })).not.toBeInTheDocument();
  });
});

describe('P6-04 Home’s money moves row', () => {
  it.each([
    [390, 'money-moves'],
    // F-02: Weekly allocation (was Investment income).
    [1440, 'weekly-allocation'],
  ])('at %ipx, "Open" goes to %s', async (width, route) => {
    setWidth(width);
    const onNavigate = vi.fn();
    render(
      <RoleProvider role="owner">
        <DashboardPage
          onNavigate={onNavigate}
          client={{
            ...weekStub,
            forecastPage: { query: () => Promise.resolve(seededForecast) },
            dashboardPage: { query: () => Promise.resolve(dashboard2026) },
            weekPage: { query: () => Promise.resolve({ ...emptyWeek, income: novemberIncome }) },
          }}
        />
      </RoleProvider>,
    );

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Open Week 3 money moves' }));

    expect(onNavigate).toHaveBeenCalledWith(route);
  });
});

describe('P6-05 Home’s "Mark received" is a bottom sheet', () => {
  it('opens in a sheet, which closes once saved', async () => {
    const { calls, user } = open();
    const week = await thisWeek();
    await user.click(within(week).getByRole('button', { name: /^Mark Paycheck · Main job/ }));
    const sheet = screen.getByRole('dialog', { name: 'Mark Paycheck · Main job received' });
    await user.click(within(sheet).getByRole('button', { name: 'Confirm received' }));

    expect(calls.pay).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
