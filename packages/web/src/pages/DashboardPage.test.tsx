import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DashboardData } from '@withinmeans/domain';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { DashboardPage } from './DashboardPage';
import { dashboard2026, dashboard2027 } from './dashboardFixture';
import { forecastStub } from './forecastStub';
import { weekStub } from './weekStub';

function open(role: Role = 'owner', base: DashboardData = dashboard2026) {
  const query = vi.fn((input: { year?: number }): Promise<DashboardData> => {
    if (input.year === undefined || input.year === 2026) return Promise.resolve(base);
    return Promise.resolve({ ...dashboard2027, year: input.year });
  });
  render(
    <RoleProvider role={role}>
      <DashboardPage client={{ ...forecastStub, ...weekStub, dashboardPage: { query } }} />
    </RoleProvider>,
  );
  return { query, user: userEvent.setup() };
}

const loaded = () => screen.findByRole('heading', { level: 1, name: 'Your 2026 at a glance' });
const monthView = () => screen.getByRole('region', { name: 'Month view' });

describe('P4-02 the header and the year (spec §6.1)', () => {
  it('shows a loading state, then the year for this year', async () => {
    const { query } = open();

    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    await loaded();
    expect(query).toHaveBeenCalledWith({});
  });

  it('shows an error when the year cannot be loaded', async () => {
    render(
      <DashboardPage
        client={{
          ...forecastStub,
          ...weekStub,
          dashboardPage: { query: () => Promise.reject(new Error('no')) },
        }}
      />,
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('switches between the previous, current and next year', async () => {
    const { query, user } = open();
    await loaded();
    const years = within(screen.getByRole('group', { name: 'Year' }));

    expect(years.getByRole('button', { name: '2026' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(years.getByRole('button', { name: '2025' }));

    await waitFor(() => expect(query).toHaveBeenLastCalledWith({ year: 2025 }));
    expect(years.getByRole('button', { name: '2025' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('P4-02 the verdict and year tiles', () => {
  it('shows the §5.6 verdict and what has been saved so far', async () => {
    open();
    await loaded();
    const banner = screen.getByRole('region', { name: 'Year verdict' });

    expect(banner).toHaveTextContent(
      "You've spent 84% of what came in. March went over. 1 month (June) ran tight.",
    );
    expect(banner).toHaveTextContent('Saved so far');
    // $12,167.86 from the fixture's own cents (the design's $12,167 is a dollar off).
    expect(banner).toHaveTextContent('$12,168');
  });

  it('shows money in, total spent, savings rate and investment income', async () => {
    open();
    await loaded();
    const tiles = within(screen.getByRole('region', { name: 'Year tiles' }));

    expect(tiles.getByText('Money in').closest('div')).toHaveTextContent('$74,927');
    expect(tiles.getByText('Total spent').closest('div')).toHaveTextContent('$62,760');
    expect(tiles.getByText('Savings rate').closest('div')).toHaveTextContent('16%');
    expect(tiles.getByText('Investment income').closest('div')).toHaveTextContent('$1,913');
  });
});

describe('P4-02 the month view', () => {
  it('opens on this month with its figures (T8)', async () => {
    open();
    await loaded();

    expect(within(monthView()).getByRole('heading', { name: 'November 2026' })).toBeInTheDocument();
    expect(monthView()).toHaveTextContent('$7,389.43');
    expect(monthView()).toHaveTextContent('$5,639.57');
    expect(monthView()).toHaveTextContent('$1,749.86');
    expect(monthView()).toHaveTextContent('76%');
    expect(monthView()).toHaveTextContent('Within means');
    expect(monthView()).toHaveTextContent('↑ $475.43 vs Oct');
  });

  it('has twelve month chips, with a month not started disabled', async () => {
    open();
    await loaded();
    const chips = within(screen.getByRole('group', { name: 'Month' }));

    expect(chips.getAllByRole('button')).toHaveLength(12);
    expect(chips.getByRole('button', { name: /^Dec/ })).toBeDisabled();
    expect(chips.getByRole('button', { name: /^Nov/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('a month chip selects it in the month view (T11: March was over)', async () => {
    const { user } = open();
    await loaded();

    await user.click(
      within(screen.getByRole('group', { name: 'Month' })).getByRole('button', { name: /^Mar/ }),
    );

    expect(within(monthView()).getByRole('heading', { name: 'March 2026' })).toBeInTheDocument();
    expect(monthView()).toHaveTextContent('$6,557.00');
    expect(monthView()).toHaveTextContent('$7,480.00');
    expect(monthView()).toHaveTextContent('−$923.00');
    expect(monthView()).toHaveTextContent('Over');
  });

  it('shows how many recurring bills the investments covered (T9)', async () => {
    open();
    await loaded();
    const covered = screen.getByRole('region', {
      name: 'Recurring bills paid by your investments',
    });

    expect(covered).toHaveTextContent('6 of 12');
    expect(covered).toHaveTextContent('bills fully covered');
    expect(covered).toHaveTextContent('Phone');
  });
});

describe('P4-02 the money in vs. money out chart', () => {
  it('Clicking a month in the chart selects it in the month view', async () => {
    const { user } = open();
    await loaded();
    const chart = screen.getByRole('figure', { name: 'Money in vs. money out' });

    await user.click(within(chart).getByRole('button', { name: /^Mar: money in/ }));

    expect(within(monthView()).getByRole('heading', { name: 'March 2026' })).toBeInTheDocument();
    expect(monthView()).toHaveTextContent('Over');
    expect(
      within(screen.getByRole('group', { name: 'Month' })).getByRole('button', { name: /^Mar/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('has a text equivalent for every month', async () => {
    open();
    await loaded();
    const words = within(
      screen.getByRole('list', { name: 'Money in vs. money out, in words' }),
    ).getAllByRole('listitem');

    expect(words).toHaveLength(12);
    expect(words[10]).toHaveTextContent('Nov: money in $7,389.43, money out $5,639.57');
    expect(words[11]).toHaveTextContent('Dec: not started');
  });

  it('does not offer a month not started as a bar to select', async () => {
    open();
    await loaded();

    expect(screen.queryByRole('button', { name: /^Dec: money in/ })).not.toBeInTheDocument();
  });
});

describe('P4-02 investment income and where it went', () => {
  it('charts investment income by type, with a text equivalent', async () => {
    open();
    await loaded();
    const region = screen.getByRole('region', { name: 'Investment income, by type' });
    const words = within(
      screen.getByRole('list', { name: 'Investment income by type, in words' }),
    ).getAllByRole('listitem');

    expect(region).toHaveTextContent('Options $960');
    expect(region).toHaveTextContent('Weekly $279');
    expect(region).toHaveTextContent('Monthly $674');
    expect(words).toHaveLength(12);
    expect(words[10]).toHaveTextContent('Nov: options $960.00, weekly $278.73, monthly $674.45');
  });

  it('shows where the year’s investment income went, by bucket', async () => {
    open();
    await loaded();
    const region = screen.getByRole('region', { name: 'Where it went' });

    expect(region).toHaveTextContent('Long-term savings');
    expect(region).toHaveTextContent('Checking');
    expect(region).toHaveTextContent('$396.57');
  });
});

describe('P4-02 the month-by-month table', () => {
  it('has a row for each month with its status', async () => {
    open();
    await loaded();
    const table = screen.getByRole('table', { name: 'Month by month' });
    const march = within(table).getByRole('row', { name: /^March 2026/ });

    expect(march).toHaveTextContent('$6,200');
    expect(march).toHaveTextContent('$357');
    expect(march).toHaveTextContent('$7,480');
    expect(march).toHaveTextContent('−$923');
    expect(march).toHaveTextContent('Over');
    expect(march).toHaveTextContent('114');
    expect(within(table).getByRole('row', { name: /^June 2026/ })).toHaveTextContent('Tight');
    expect(within(table).getByRole('row', { name: /^November 2026/ })).toHaveTextContent(
      'Within means',
    );
  });

  it('does not list a month not started', async () => {
    open();
    await loaded();

    expect(
      within(screen.getByRole('table', { name: 'Month by month' })).queryByRole('row', {
        name: /^December 2026/,
      }),
    ).not.toBeInTheDocument();
  });
});

describe('P4-02 next year (spec §6.1)', () => {
  it('Next year shows its empty state', async () => {
    const { user } = open();
    await loaded();

    await user.click(
      within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: '2027' }),
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your 2027 at a glance' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/2027 hasn’t started yet/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Month view' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Month by month' })).not.toBeInTheDocument();
    // The switcher stays, so a way back to this year remains.
    expect(screen.getByRole('button', { name: '2026' })).toBeInTheDocument();
  });
});

describe('P4-02 view-only members', () => {
  it('can read the Dashboard, which has no write controls', async () => {
    open('view');
    await loaded();

    expect(screen.getByRole('region', { name: 'Year verdict' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument();
  });
});

describe('P4-02 stepping through months and investment growth', () => {
  it('steps to the previous and next month started, and stops at the ends', async () => {
    const { user } = open();
    await loaded();
    const next = screen.getByRole('button', { name: 'Next month' });

    expect(next).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(within(monthView()).getByRole('heading', { name: 'October 2026' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(within(monthView()).getByRole('heading', { name: 'November 2026' })).toBeInTheDocument();
  });

  it('cannot step before January', async () => {
    const { user } = open();
    await loaded();
    await user.click(
      within(screen.getByRole('group', { name: 'Month' })).getByRole('button', { name: /^Jan/ }),
    );

    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  });

  it('shows how investment income has grown since the first month', async () => {
    const grown: DashboardData = {
      ...dashboard2026,
      payments: [
        ...dashboard2026.payments,
        { id: 'j', ticker: 'QDTE', date: '2026-01-07', amountCents: 50_000, incomeType: 'weekly' },
      ],
    };
    open('owner', grown);
    await loaded();

    expect(
      within(screen.getByRole('region', { name: 'Year tiles' })).getByText('↑ 283% Jan → Nov'),
    ).toBeInTheDocument();
  });
});

describe('P4-02 the year switcher stays on the household’s years', () => {
  it('always offers last year, this year and next year, whichever is shown', async () => {
    const { user } = open();
    await loaded();
    const years = () =>
      within(screen.getByRole('group', { name: 'Year' }))
        .getAllByRole('button')
        .map((b) => b.textContent);

    await user.click(
      within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: '2027' }),
    );
    await screen.findByRole('heading', { level: 1, name: 'Your 2027 at a glance' });

    expect(years()).toEqual(['2025', '2026', '2027']);
  });
});

describe('P4-06 the Start banner', () => {
  const ended = { ...dashboard2026, toStart: { from: '2026-11', to: '2026-12' } };

  it('says the month has ended and goes to the Start flow', async () => {
    const onNavigate = vi.fn();
    render(
      <RoleProvider role="owner">
        <DashboardPage
          onNavigate={onNavigate}
          client={{
            ...forecastStub,
            ...weekStub,
            dashboardPage: { query: () => Promise.resolve(ended) },
          }}
        />
      </RoleProvider>,
    );
    await loaded();

    expect(screen.getByText('November has ended.')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start December' }));

    expect(onNavigate).toHaveBeenCalledWith('start-month');
  });

  it('T21: shows a view-only member no banner button', async () => {
    open('view', ended);
    await loaded();

    expect(screen.queryByRole('button', { name: 'Start December' })).not.toBeInTheDocument();
  });
});

describe('F-04 quarterly dividends on the dashboard', () => {
  const withKo: DashboardData = {
    ...dashboard2026,
    payments: [
      ...dashboard2026.payments,
      { id: 'q1', ticker: 'KO', date: '2026-11-16', amountCents: 12_000, incomeType: 'quarterly' },
    ],
  };

  it('charts quarterly dividends with the other types, in words too', async () => {
    open('owner', withKo);
    await loaded();
    const region = screen.getByRole('region', { name: 'Investment income, by type' });
    const words = within(
      screen.getByRole('list', { name: 'Investment income by type, in words' }),
    ).getAllByRole('listitem');

    expect(region).toHaveTextContent('Quarterly $120');
    expect(words[10]).toHaveTextContent(
      'Nov: options $960.00, weekly $278.73, monthly $674.45, quarterly $120.00',
    );
  });

  it('shows reinvest quarterly among where it went', async () => {
    open('owner', withKo);
    await loaded();

    expect(screen.getByRole('region', { name: 'Where it went' })).toHaveTextContent(
      'Reinvest · quarterly payers',
    );
  });
});
