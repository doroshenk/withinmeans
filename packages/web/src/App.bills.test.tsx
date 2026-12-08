import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { AuthClient } from './auth/types';
import { accountsStub } from './pages/accountsStub';
import { billsPageStub } from './pages/billsPageStub';
import { cardsStub } from './pages/cardsStub';
import { categoriesStub } from './pages/categoriesStub';
import type { MeResult } from './pages/Hello';
import { otherIncomeStub } from './pages/otherIncomeStub';
import { paychecksPageStub } from './pages/paychecksPageStub';
import { paychecksStub } from './pages/paychecksStub';
import { recurringBillsStub } from './pages/recurringBillsStub';
import { welcomeStub } from './pages/welcomeStub';
import { holdingsStub } from './pages/holdingsStub';
import { emptyIncome, incomeStub } from './pages/incomeStub';
import { dashboardStub } from './pages/dashboardStub';
import { splitsStub } from './pages/splitsStub';
import { startMonthStub } from './pages/startMonthStub';
import { startDecember } from './pages/startMonthFixture';

const member: MeResult = {
  user: { name: 'Sam', email: 'sam@example.com' },
  household: { name: 'The Examples', role: 'owner' },
};

function start(
  overrides: Partial<typeof billsPageStub & typeof incomeStub & typeof startMonthStub> = {},
) {
  const auth: AuthClient = {
    signIn: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(),
    forgotPassword: vi.fn(() => Promise.resolve()),
    resetPassword: vi.fn(() => Promise.resolve()),
    getAccessToken: vi.fn(() => Promise.resolve('token')),
  };
  const unused = () => Promise.reject(new Error('not used here'));
  const client = {
    me: { query: () => Promise.resolve(member) },
    exportData: { query: unused },
    signUp: { mutate: unused },
    invitePartner: { mutate: unused },
    resendInvite: { mutate: unused },
    inviteDetails: { query: unused },
    acceptInvite: { mutate: unused },
    ...accountsStub,
    ...billsPageStub,
    ...cardsStub,
    ...categoriesStub,
    ...recurringBillsStub,
    ...otherIncomeStub,
    ...paychecksPageStub,
    ...paychecksStub,
    ...welcomeStub,
    ...holdingsStub,
    ...splitsStub,
    ...startMonthStub,
    ...incomeStub,
    ...dashboardStub,
    setupProgress: { query: () => Promise.resolve([]) },
    saveSetupStep: { mutate: () => Promise.resolve({}) },
    ...overrides,
  };
  render(<App auth={auth} createClient={() => client} />);
  return userEvent.setup();
}

const nav = () => screen.getByRole('navigation', { name: 'Main' });

describe('P2-06 getting to the Bills & cash flow page', () => {
  it('opens from the sidebar, and links on to Recurring bills', async () => {
    const user = start();
    await screen.findByRole('heading', { name: 'Hello Sam' });

    await user.click(within(nav()).getByRole('link', { name: 'Bills & cash flow' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'November 2026' }),
    ).toBeInTheDocument();
    expect(within(nav()).getByRole('link', { name: 'Bills & cash flow' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(await screen.findByRole('button', { name: 'Add recurring bills' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Recurring bills' }),
    ).toBeInTheDocument();
  });
});

describe('P3-10 getting from the Bills page to the money moves', () => {
  it('opens Investment income on the month shown', async () => {
    const asked = vi.fn();
    const user = start({
      billsPage: {
        query: async () => ({
          ...(await billsPageStub.billsPage.query({})),
          ym: '2026-10',
          checkingMovedCents: 35_805,
          investmentIncomeCents: 191_318,
        }),
      },
      incomePage: {
        query: (input) => {
          asked(input);
          return Promise.resolve({ ...emptyIncome, ym: '2026-10' });
        },
      },
    });
    await screen.findByRole('heading', { name: 'Hello Sam' });
    await user.click(within(nav()).getByRole('link', { name: 'Bills & cash flow' }));

    await user.click(await screen.findByRole('link', { name: 'See this month’s money moves →' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'October 2026' }),
    ).toBeInTheDocument();
    expect(asked).toHaveBeenCalledWith({ ym: '2026-10' });
  });
});

describe('P4-06 getting to the Start flow', () => {
  it('opens from the banner on Bills', async () => {
    const data = await billsPageStub.billsPage.query({});
    const toStart = { from: '2026-11', to: '2026-12' };
    const user = start({
      billsPage: { query: () => Promise.resolve({ ...data, toStart }) },
      startMonthPage: {
        query: () => Promise.resolve({ today: '2026-11-30', start: startDecember }),
      },
    });

    await screen.findByRole('heading', { name: 'Hello Sam' });
    await user.click(within(nav()).getByRole('link', { name: 'Bills & cash flow' }));
    await user.click(await screen.findByRole('button', { name: 'Start December' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Start December 2026' }),
    ).toBeInTheDocument();
  });

  it('keeps the choices made while a link is followed and come back from', async () => {
    const data = await billsPageStub.billsPage.query({});
    const toStart = { from: '2026-11', to: '2026-12' };
    const user = start({
      billsPage: { query: () => Promise.resolve({ ...data, toStart }) },
      startMonthPage: {
        query: () => Promise.resolve({ today: '2026-11-30', start: startDecember }),
      },
    });
    const paid = () =>
      within(screen.getByRole('group', { name: 'Water & sewer' })).getByRole('button', {
        name: 'Paid',
      });
    await screen.findByRole('heading', { name: 'Hello Sam' });
    await user.click(within(nav()).getByRole('link', { name: 'Bills & cash flow' }));
    await user.click(await screen.findByRole('button', { name: 'Start December' }));
    await screen.findByRole('group', { name: 'Water & sewer' });
    await user.click(paid());

    await user.click(screen.getByRole('button', { name: 'Enter balance' }));
    await user.click(await screen.findByRole('button', { name: 'Start December' }));

    await screen.findByRole('group', { name: 'Water & sewer' });
    expect(paid()).toHaveAttribute('aria-pressed', 'true');
  });
});
