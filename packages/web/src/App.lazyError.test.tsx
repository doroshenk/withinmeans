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
import { holdingsStub } from './pages/holdingsStub';
import { incomeStub } from './pages/incomeStub';
import { dashboardStub } from './pages/dashboardStub';
import { splitsStub } from './pages/splitsStub';
import { startMonthStub } from './pages/startMonthStub';
import { otherIncomeStub } from './pages/otherIncomeStub';
import { paychecksPageStub } from './pages/paychecksPageStub';
import { paychecksStub } from './pages/paychecksStub';
import { recurringBillsStub } from './pages/recurringBillsStub';
import { welcomeStub } from './pages/welcomeStub';

const member: MeResult = {
  user: { name: 'Sam', email: 'sam@example.test' },
  household: { name: 'The Examples', role: 'owner' },
};

function start() {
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
    ...incomeStub,
    ...dashboardStub,
    ...startMonthStub,
    setupProgress: { query: () => Promise.resolve([]) },
    saveSetupStep: { mutate: () => Promise.resolve({}) },
  };
  render(<App auth={auth} createClient={() => client} />);
  return userEvent.setup();
}

const nav = () => screen.getByRole('navigation', { name: 'Main' });

// H-15: the Accounts page's code fails to download (offline, a flaky phone connection).
vi.mock('./pages/AccountsPage', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

describe('H-15: a page whose code fails to load', () => {
  it('H-15: says so inside the app, with a way to reload, instead of a blank screen', async () => {
    const user = start();
    await screen.findByRole('heading', { name: 'Hello Sam' });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await user.click(within(nav()).getByRole('link', { name: 'Accounts' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("This page didn't load");
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(within(nav()).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('H-15: another page still opens after one failed to load', async () => {
    const user = start();
    await screen.findByRole('heading', { name: 'Hello Sam' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await user.click(within(nav()).getByRole('link', { name: 'Accounts' }));
    await screen.findByRole('alert');

    await user.click(within(nav()).getByRole('link', { name: 'Recurring bills' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Recurring bills' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
