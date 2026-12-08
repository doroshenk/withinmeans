import { render, screen } from '@testing-library/react';
import { accountsStub } from './pages/accountsStub';
import { billsPageStub } from './pages/billsPageStub';
import { cardsStub } from './pages/cardsStub';
import { categoriesStub } from './pages/categoriesStub';
import { otherIncomeStub } from './pages/otherIncomeStub';
import { paychecksPageStub } from './pages/paychecksPageStub';
import { paychecksStub } from './pages/paychecksStub';
import { recurringBillsStub } from './pages/recurringBillsStub';
import { welcomeStub } from './pages/welcomeStub';
import { holdingsStub } from './pages/holdingsStub';
import { incomeStub } from './pages/incomeStub';
import { dashboardStub } from './pages/dashboardStub';
import { splitsStub } from './pages/splitsStub';
import { startMonthStub } from './pages/startMonthStub';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { AuthClient } from './auth/types';
import type { MeResult } from './pages/Hello';

function setup(token: string | undefined, location?: { pathname: string; search: string }) {
  const auth: AuthClient = {
    signIn: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(),
    forgotPassword: vi.fn(() => Promise.resolve()),
    resetPassword: vi.fn(() => Promise.resolve()),
    getAccessToken: vi.fn(() => Promise.resolve(token)),
  };
  const me: MeResult = {
    user: { name: 'Sam', email: 'sam@example.com' },
    household: { name: 'The Examples', role: 'owner' },
  };
  const pending = {
    id: 'inv-1',
    name: 'Pat',
    email: 'pat@example.com',
    status: 'pending' as const,
    daysLeft: 7,
  };
  const invitePartner = vi.fn((_input: unknown) => Promise.resolve(pending));
  const inviteDetails = vi.fn((_input: unknown) =>
    Promise.resolve({
      inviterName: 'Sam',
      householdName: 'The Examples',
      inviteeName: 'Pat',
      email: 'pat@example.com',
      role: 'full' as const,
      note: '',
    }),
  );
  const acceptInvite = vi.fn((_input: unknown) => Promise.resolve({ status: 'joined' }));
  const createClient = vi.fn(() => ({
    me: { query: () => Promise.resolve(me) },
    exportData: { query: () => Promise.reject(new Error('not used here')) },
    signUp: { mutate: () => Promise.resolve({ status: 'created' }) },
    invitePartner: { mutate: invitePartner },
    resendInvite: { mutate: () => Promise.resolve(pending) },
    inviteDetails: { query: inviteDetails },
    acceptInvite: { mutate: acceptInvite },
    ...accountsStub,
    ...cardsStub,
    ...categoriesStub,
    ...recurringBillsStub,
    ...otherIncomeStub,
    ...billsPageStub,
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
  }));
  render(
    <App
      auth={auth}
      createClient={createClient}
      {...(location === undefined ? {} : { location })}
    />,
  );
  return { auth, invitePartner, inviteDetails, acceptInvite, user: userEvent.setup() };
}

describe('P5-02 reaching the Year in review (spec §6.11)', () => {
  it('opens from the dashboard header, and goes back', async () => {
    const { user } = setup('tok');

    await user.click(await screen.findByRole('button', { name: 'Year in review' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your 2026 in review' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '← Back to dashboard' }));
    expect(await screen.findByRole('heading', { name: 'Hello Sam' })).toBeInTheDocument();
  });
});
