import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { YearReviewPageData } from '@withinmeans/domain';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { YearReviewPage } from './YearReviewPage';
import { yearReview2025, yearReview2026 } from './yearReviewFixture';

function open(role: Role = 'owner', data: YearReviewPageData = yearReview2026) {
  const query = vi.fn((input: { year?: number }): Promise<YearReviewPageData> =>
    Promise.resolve(input.year === 2025 ? yearReview2025 : data),
  );
  const onNavigate = vi.fn();
  render(
    <RoleProvider role={role}>
      <YearReviewPage client={{ yearReviewPage: { query } }} onNavigate={onNavigate} />
    </RoleProvider>,
  );
  return { query, onNavigate, user: userEvent.setup() };
}

const loaded = () => screen.findByRole('heading', { level: 1, name: 'Your 2026 in review' });
const region = (name: string) => within(screen.getByRole('region', { name }));
const chart = () => region('What you kept each month');

describe('P5-02 the Year in review (spec §6.11)', () => {
  it('Clicking a month in the kept chart shows its details', async () => {
    const { user } = open();
    await loaded();
    const details = () => chart().getByRole('status');

    // The toughest month is picked to start with.
    expect(details()).toHaveTextContent('March 2026');
    expect(details()).toHaveTextContent('Kept −$670');
    expect(details()).toHaveTextContent('Roof repair ($1,850 one-time bill)');

    await user.click(chart().getByRole('button', { name: /^October/ }));

    expect(details()).toHaveTextContent('October 2026');
    expect(details()).toHaveTextContent('In $6,600');
    expect(details()).toHaveTextContent('Out $5,120');
    expect(details()).toHaveTextContent('Kept $1,480');
    expect(details()).toHaveTextContent('Your best month of the year.');
    expect(chart().getByRole('button', { name: /^October/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('Current year shows as a preview', async () => {
    open();
    await loaded();

    expect(
      screen.getByText(
        'Preview · January–October actual, November–December projected · final on January 1, 2027',
      ),
    ).toBeInTheDocument();
    expect(region('Year verdict').getByText('On track for 2026')).toBeInTheDocument();
    const december = chart().getByRole('button', { name: /^December/ });
    expect(december).toHaveAccessibleName(/projected/);
    expect(december.querySelector('.review-bar-projected')).not.toBeNull();
    expect(region('Your balances').getByText('January 1 → today')).toBeInTheDocument();
  });

  it('P6-07: each month bar carries its figure and name for the chart to draw', async () => {
    open();
    await loaded();
    const october = chart().getByRole('button', { name: /^October/ });

    expect(october.querySelector('.review-value')).toHaveAttribute('data-value', '$1.5k');
    expect(october.querySelector('.chart-label')).toHaveAttribute('data-value', 'Oct');
    expect(october).toHaveAccessibleName('October: kept $1,480');
  });

  it('shows loading, then asks for this year', async () => {
    const { query } = open();

    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    await loaded();
    expect(query).toHaveBeenCalledWith({});
  });

  it('shows an error when it cannot be loaded', async () => {
    render(
      <YearReviewPage
        client={{ yearReviewPage: { query: () => Promise.reject(new Error('no')) } }}
      />,
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('shows every section of the review', async () => {
    open();
    await loaded();

    expect(region('Year verdict').getByRole('heading', { level: 2 })).toHaveTextContent(
      'You lived within your means 11 of 12 months.',
    );
    for (const name of ['Money in', 'Money out', 'Investment income', 'Kept']) {
      expect(region('Year totals').getByText(name)).toBeInTheDocument();
    }
    expect(region('Highlights').getByText('Best month')).toBeInTheDocument();
    expect(region('Investment income').getByText('Weekly & daily dividends')).toBeInTheDocument();
    expect(region('Bills covered by investment income').getByText('January')).toBeInTheDocument();
    expect(region('Where the money went').getByRole('cell', { name: 'Housing' })).toBeVisible();
    expect(region('Your balances').getByText('Checking')).toBeInTheDocument();
    expect(region('Your balances').getByText('↑ $26 less owed')).toBeInTheDocument();
    expect(region('Getting ready for 2027').getByText('Start January 2027')).toBeInTheDocument();
  });

  it('compares a finished year with the one before', async () => {
    open('owner', {
      ...yearReview2026,
      today: '2027-03-10',
      previousMonths: yearReview2026.months.map((m) => ({
        ...m,
        ym: m.ym.replace('2026', '2025'),
        checkingMovedCents: m.status === 'not-started' ? 0 : 10_000,
      })),
    });
    await loaded();

    expect(region('Year verdict').getByText('Your 2026')).toBeInTheDocument();
    expect(region('Year totals').getAllByText(/ vs 2025$/)).toHaveLength(4);
    expect(
      region('Where the money went').getByRole('columnheader', { name: 'vs 2025' }),
    ).toBeInTheDocument();
    expect(region('Your balances').getByText('January 1 → December 31')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Getting ready for 2027' }),
    ).not.toBeInTheDocument();
  });

  it('says No change for a balance or debt that did not move', async () => {
    open('owner', {
      ...yearReview2026,
      balances: [{ name: 'Checking', startCents: 1_000, endCents: 1_000 }],
      cardsOwed: { startCents: 0, endCents: 0 },
    });
    await loaded();

    // The account, the cards and the overall line.
    expect(region('Your balances').getAllByText(/No change/)).toHaveLength(3);
    expect(region('Your balances').queryByText(/↑/)).not.toBeInTheDocument();
  });

  it('marks an income type that fell', async () => {
    open('owner', {
      ...yearReview2026,
      previousMonths: yearReview2026.months.map((m) => ({
        ...m,
        ym: m.ym.replace('2026', '2025'),
      })),
      payments: [
        ...yearReview2026.payments,
        {
          id: 'old',
          ticker: 'JEPQ',
          date: '2025-01-10',
          amountCents: 5_000,
          incomeType: 'monthly',
        },
      ],
    });
    await loaded();

    expect(region('Investment income').getByText('↓ $50 (−100%)')).toHaveClass('review-change-bad');
  });

  it('switches to last year, which says when nothing was started', async () => {
    const { query, user } = open();
    await loaded();

    await user.click(
      within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: '2025' }),
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Nothing to review for 2025.' }),
    ).toBeInTheDocument();
    expect(query).toHaveBeenLastCalledWith({ year: 2025 });
    expect(screen.queryByText(/^Preview/)).not.toBeInTheDocument();
  });

  it('goes back to the dashboard and on to what next year needs', async () => {
    const { onNavigate, user } = open('owner', {
      ...yearReview2026,
      toStart: { from: '2026-12', to: '2027-01' },
    });
    await loaded();

    await user.click(screen.getByRole('button', { name: '← Back to dashboard' }));
    await user.click(screen.getByRole('button', { name: 'Open splits' }));
    await user.click(screen.getByRole('button', { name: 'Review bills' }));
    await user.click(screen.getByRole('button', { name: 'Start the new year' }));

    expect(onNavigate.mock.calls.flat()).toEqual([
      'dashboard',
      'allocation',
      'recurring',
      'start-month',
    ]);
  });

  it('offers to start the new year only when January is the next month to start', async () => {
    open();
    await loaded();

    expect(screen.queryByRole('button', { name: 'Start the new year' })).not.toBeInTheDocument();
  });

  it('gives a view-only member no write buttons', async () => {
    open('view');
    await loaded();

    expect(screen.queryByRole('button', { name: 'Add a savings bill' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open splits' })).toBeInTheDocument();
  });
});

describe('P6-06 "View last year in review" from a new year', () => {
  it('opens on the year before this one', async () => {
    render(
      <YearReviewPage
        previous
        client={{
          yearReviewPage: {
            query: ({ year }) => Promise.resolve(year === 2025 ? yearReview2025 : yearReview2026),
          },
        }}
      />,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your 2025 in review' }),
    ).toBeInTheDocument();
  });
});

describe('F-04 quarterly dividends in the review', () => {
  it('lists quarterly dividends by type, and reinvest quarterly where it went', async () => {
    open('owner', {
      ...yearReview2026,
      payments: [
        ...yearReview2026.payments,
        { id: 'q', ticker: 'KO', date: '2026-03-16', amountCents: 50_000, incomeType: 'quarterly' },
      ],
    });
    await loaded();

    expect(region('Investment income').getByText('Quarterly dividends')).toBeInTheDocument();
    expect(
      region('Investment income').getAllByText('Reinvest · quarterly payers'),
    ).not.toHaveLength(0);
  });
});
