import type { DashboardData } from '@withinmeans/domain';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { DashboardPage } from './DashboardPage';
import type { WeekData } from './dashboard/types';
import { dashboard2026 } from './dashboardFixture';
import { dashboardStub, emptyDashboard } from './dashboardStub';
import { emptyWeek } from './weekStub';

/** November is the first month: set up, with a paycheck expected and nothing recorded. */
const firstMonth: DashboardData = {
  ...emptyDashboard,
  months: emptyDashboard.months.map((month, i) =>
    i === 10
      ? { ...month, status: 'open', paychecks: [{ expectedCents: 322_500, receivedCents: null }] }
      : month,
  ),
};

const week = {
  ...emptyWeek,
  cards: [{ cardId: 'a', name: 'Gas card', statementDay: null, enteredYms: [] }],
  paychecks: [{ id: 'p1', name: 'Main job', expectedDate: '2026-11-20', expectedCents: 322_500 }],
};

function open(options: { data?: DashboardData; role?: Role; week?: WeekData } = {}) {
  const onNavigate = vi.fn();
  const onStartSetup = vi.fn();
  render(
    <RoleProvider role={options.role ?? 'owner'}>
      <DashboardPage
        onNavigate={onNavigate}
        onStartSetup={onStartSetup}
        client={{
          ...dashboardStub,
          setupProgress: {
            query: () =>
              Promise.resolve([
                { step: 7, status: 'skipped' as const },
                { step: 9, status: 'done' as const },
              ]),
          },
          dashboardPage: { query: () => Promise.resolve(options.data ?? firstMonth) },
          weekPage: { query: () => Promise.resolve(options.week ?? week) },
        }}
      />
    </RoleProvider>,
  );
  return { onNavigate, onStartSetup, user: userEvent.setup() };
}

const checklist = () => screen.findByRole('region', { name: 'Your first month' });

describe('P6-06 the dashboard’s empty state', () => {
  it('says the dashboard fills in, with one next step and one alternative', async () => {
    const { onNavigate, user } = open();

    const main = await screen.findByRole('region', {
      name: 'Your dashboard fills in as the month goes',
    });
    expect(main).toHaveTextContent('You’re set up for November.');
    await user.click(within(main).getByRole('button', { name: 'Mark your first paycheck' }));
    await user.click(within(main).getByRole('button', { name: 'Log investment income' }));
    expect(onNavigate.mock.calls).toEqual([['paychecks'], ['investment-income']]);
    expect(screen.queryByRole('figure')).not.toBeInTheDocument();
  });

  it('previews the figures to come at $0.00', async () => {
    open();

    const preview = await screen.findByRole('region', { name: 'What you’ll see here' });
    for (const label of ['Money in', 'Money out', 'Kept']) {
      expect(preview).toHaveTextContent(`${label}$0.00`);
    }
    expect(preview).toHaveTextContent('Bills covered0%');
  });

  it('shows the checklist, and its links go there', async () => {
    const { onNavigate, onStartSetup, user } = open();
    const list = await checklist();

    expect(list).toHaveTextContent('1 of 5 done');
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(list).toHaveTextContent('Mark your Nov 20 paycheck received');
    await user.click(within(list).getByRole('button', { name: 'Enter balances →' }));
    await user.click(within(list).getByRole('button', { name: 'Review →' }));
    expect(onNavigate).toHaveBeenCalledWith('bills');
    expect(onStartSetup).toHaveBeenCalledOnce();
  });

  it('says which items are done', async () => {
    open();
    const list = await checklist();

    expect(within(list).getByRole('listitem', { name: 'Finish setup, done' })).toBeInTheDocument();
    expect(
      within(list).getByRole('listitem', { name: 'Add your holdings, to do' }),
    ).toBeInTheDocument();
  });

  it('gives a view-only member no buttons or checklist', async () => {
    open({ role: 'view' });

    const main = await screen.findByRole('region', {
      name: 'Your dashboard fills in as the month goes',
    });
    expect(within(main).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your first month' })).not.toBeInTheDocument();
  });

  it('shows neither once months have gone by', async () => {
    open({ data: dashboard2026 });

    expect(await screen.findByRole('figure', { name: 'Money in vs. money out' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Your first month' })).not.toBeInTheDocument();
  });
});

describe('P6-06 the dashboard’s smaller states', () => {
  const active: DashboardData = {
    ...firstMonth,
    months: firstMonth.months.map((month, i) =>
      i === 10
        ? {
            ...month,
            bills: [{ name: 'Water', estimateCents: 6_800, actualCents: null, kind: 'recurring' }],
            paychecks: [{ expectedCents: 322_500, receivedCents: 322_500 }],
          }
        : month,
    ),
  };

  it('waits for a second month before drawing money in vs. out', async () => {
    const { onNavigate, user } = open({ data: active });

    const chart = await screen.findByRole('region', { name: 'Money in vs. money out chart' });
    expect(chart).toHaveTextContent('Not enough months yet');
    await user.click(within(chart).getByRole('button', { name: 'Open this month →' }));
    expect(onNavigate).toHaveBeenCalledWith('bills');
  });

  it('says nothing has been moved to checking, and where to do it', async () => {
    const { onNavigate, user } = open({ data: active });

    const covered = await screen.findByRole('region', {
      name: 'Recurring bills paid by your investments',
    });
    expect(covered).toHaveTextContent('Nothing moved to checking yet');
    await user.click(within(covered).getByRole('button', { name: 'Go to money moves →' }));
    expect(onNavigate).toHaveBeenCalledWith('money-moves');
  });

  it('says you are all caught up when nothing is due', async () => {
    open({ data: active, week: emptyWeek });

    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'This week' })).toHaveTextContent(
        'Nothing due, expected or waiting to be moved through Wed, Nov 25.',
      ),
    );
  });

  it('greets a year not yet started, with last year one tap away', async () => {
    const { onNavigate, user } = open({
      data: {
        ...emptyDashboard,
        today: '2027-01-01',
        year: 2027,
        months: emptyDashboard.months.map((m) => ({ ...m, ym: m.ym.replace('2026', '2027') })),
        toStart: { from: '2026-12', to: '2027-01' },
      },
    });

    expect(
      await screen.findByRole('heading', { name: 'A fresh year starts here' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'View 2026 in review →' }));
    expect(onNavigate).toHaveBeenCalledWith('last-year-in-review');
  });
});
