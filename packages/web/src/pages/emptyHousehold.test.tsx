import { render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { AccountsPage } from './AccountsPage';
import { accountsStub } from './accountsStub';
import { AllocationPage } from './AllocationPage';
import { BillsPage } from './BillsPage';
import { billsPageStub } from './billsPageStub';
import { DashboardPage } from './DashboardPage';
import { dashboardStub } from './dashboardStub';
import { holdingsStub } from './holdingsStub';
import { IncomePage } from './IncomePage';
import { incomeStub } from './incomeStub';
import { otherIncomeStub } from './otherIncomeStub';
import { PaychecksPage } from './PaychecksPage';
import { paychecksPageStub } from './paychecksPageStub';
import { recurringBillsStub } from './recurringBillsStub';
import { categoriesStub } from './categoriesStub';
import { RecurringPage } from './RecurringPage';
import { splitsStub } from './splitsStub';
import { YearReviewPage } from './YearReviewPage';
import { yearReview2026 } from './yearReviewFixture';

/** A year with nothing in it. */
const noReview = {
  ...yearReview2026,
  toStart: null,
  months: yearReview2026.months.map((month) => ({
    ...month,
    status: 'not-started' as const,
    bills: [],
    paychecks: [],
    otherIncome: [],
    cards: [],
    checkingMovedCents: 0,
  })),
  trades: [],
  payments: [],
};

const PAGES: [string, ReactElement][] = [
  ['Dashboard', <DashboardPage key="d" client={dashboardStub} />],
  ['Bills', <BillsPage key="b" client={billsPageStub} />],
  [
    'Recurring bills',
    <RecurringPage key="r" client={{ ...categoriesStub, ...recurringBillsStub }} />,
  ],
  ['Paychecks', <PaychecksPage key="p" client={{ ...paychecksPageStub, ...otherIncomeStub }} />],
  ['Accounts', <AccountsPage key="a" client={{ ...accountsStub, ...holdingsStub }} />],
  ['Investment income', <IncomePage key="i" client={incomeStub} />],
  ['Allocation settings', <AllocationPage key="s" client={splitsStub} />],
  [
    'Year in review',
    <YearReviewPage
      key="y"
      client={{ yearReviewPage: { query: () => Promise.resolve(noReview) } }}
    />,
  ],
];

async function open(page: ReactElement, role: Role = 'owner') {
  const { container } = render(<RoleProvider role={role}>{page}</RoleProvider>);
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
  return container;
}

describe('P6-06 an empty household (spec §6.14)', () => {
  it.each(PAGES)(
    'No page shows a blank number or an endless spinner with an empty household: %s',
    async (_, page) => {
      const container = await open(page);

      expect(container.querySelector('[aria-busy="true"]')).toBeNull();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(container.textContent).not.toMatch(/NaN|undefined|null|Invalid|—\s*(\$|%|$)/);
    },
  );

  it.each(PAGES.filter(([name]) => name !== 'Allocation settings'))(
    '%s has a main panel with a faded preview showing $0.00',
    async (_, page) => {
      const container = await open(page);

      expect(container.querySelector('.empty-main, .empty-state')).not.toBeNull();
      expect(container.querySelector('.empty-preview')).toHaveTextContent('$0.00');
    },
  );

  it('Allocation settings tells a view-only member what is coming', async () => {
    const container = await open(<AllocationPage client={splitsStub} />, 'view');

    expect(screen.getByRole('heading', { name: 'No splits yet' })).toBeInTheDocument();
    expect(container.querySelector('.empty-preview')).toHaveTextContent('$0.00');
  });

  it('Accounts offers to add an account, or holdings', async () => {
    await open(<AccountsPage client={{ ...accountsStub, ...holdingsStub }} />);

    expect(screen.getByRole('heading', { name: 'No accounts yet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add your first account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add your holdings' })).toHaveAttribute(
      'href',
      '#holdings',
    );
  });
});
