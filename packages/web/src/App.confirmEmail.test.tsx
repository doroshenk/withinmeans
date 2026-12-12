import { render, screen } from '@testing-library/react';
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
import type { IncomeClient } from './pages/investing/types';
import { otherIncomeStub } from './pages/otherIncomeStub';
import { paychecksPageStub } from './pages/paychecksPageStub';
import { paychecksStub } from './pages/paychecksStub';
import { recurringBillsStub } from './pages/recurringBillsStub';
import { splitsStub } from './pages/splitsStub';
import { startMonthStub } from './pages/startMonthStub';
import { welcomeStub } from './pages/welcomeStub';

const member: MeResult = {
  user: { name: 'Sam', email: 'sam@example.com' },
  household: { name: 'The Examples', role: 'owner' },
};

/** H-01: the email check the signed-in session answers. */
interface EmailCheck {
  isEmailVerified: () => Promise<boolean>;
  sendEmailCode: () => Promise<void>;
  confirmEmail: (code: string) => Promise<void>;
}

function start(
  income: Partial<IncomeClient> = {},
  me: MeResult = member,
  email: Partial<EmailCheck> & Pick<AuthClient, 'twoFactor'> = {},
  location?: { pathname: string; search: string },
) {
  const auth: AuthClient = {
    signIn: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(),
    forgotPassword: vi.fn(() => Promise.resolve()),
    resetPassword: vi.fn(() => Promise.resolve()),
    getAccessToken: vi.fn(() => Promise.resolve('token')),
    ...email,
  };
  const unused = () => Promise.reject(new Error('not used here'));
  const client = {
    me: { query: () => Promise.resolve(me) },
    exportData: { query: unused },
    signUp: { mutate: unused },
    invitePartner: { mutate: unused },
    resendInvite: { mutate: unused },
    inviteDetails: { query: unused },
    acceptInvite: { mutate: unused },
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
    ...income,
    setupProgress: { query: () => Promise.resolve([]) },
    saveSetupStep: { mutate: () => Promise.resolve({}) },
  };
  render(
    <App
      auth={auth}
      createClient={() => client}
      {...(location === undefined ? {} : { location })}
    />,
  );
  return { user: userEvent.setup(), auth };
}

describe('H-01 a login must confirm its email first', () => {
  it('signed in but not confirmed: "Check your email", then the dashboard once confirmed', async () => {
    let verified = false;
    const email = {
      isEmailVerified: vi.fn(() => Promise.resolve(verified)),
      sendEmailCode: vi.fn(() => Promise.resolve()),
      confirmEmail: vi.fn((_code: string) => {
        verified = true;
        return Promise.resolve();
      }),
    };
    const { user } = start({}, member, email);

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    // A saved session reopening the app sends no email until asked (review: daily email limit).
    expect(email.sendEmailCode).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByRole('heading', { name: 'Hello Sam' })).toBeInTheDocument();
    expect(email.confirmEmail).toHaveBeenCalledWith('123456');
  });

  it('a confirmed login goes straight to the dashboard', async () => {
    const email = { isEmailVerified: vi.fn(() => Promise.resolve(true)) };
    start({}, member, email);

    expect(await screen.findByRole('heading', { name: 'Hello Sam' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Check your email' })).not.toBeInTheDocument();
  });
});

describe('H-01 accepting an invite', () => {
  it('Accepting an invite also confirms the partner’s own email', async () => {
    let verified = false;
    const email = {
      isEmailVerified: vi.fn(() => Promise.resolve(verified)),
      sendEmailCode: vi.fn(() => Promise.resolve()),
      confirmEmail: vi.fn(() => {
        verified = true;
        return Promise.resolve();
      }),
    };
    const invite = {
      inviteDetails: {
        query: () =>
          Promise.resolve({
            inviterName: 'Sam',
            householdName: 'The Examples',
            inviteeName: 'Pat',
            email: 'pat@example.com',
            role: 'full' as const,
            note: '',
          }),
      },
      acceptInvite: { mutate: () => Promise.resolve({ status: 'joined' }) },
    };
    const { user } = start(invite as Partial<IncomeClient>, member, email, {
      pathname: '/accept',
      search: '?token=tok-abc',
    });
    await user.type(await screen.findByLabelText('Password'), 'abcd1234');
    await user.click(screen.getByRole('button', { name: 'Join household' }));

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('heading', { name: 'Hello Sam' })).toBeInTheDocument();
  });
});

describe('H-09: two-step sign-in from the dashboard', () => {
  it('the dashboard opens the two-step sign-in screen, and Back returns', async () => {
    const twoFactor = {
      status: vi.fn(() => Promise.resolve(false)),
      start: vi.fn(() => Promise.resolve('SECRET')),
      finish: vi.fn(() => Promise.resolve()),
      turnOff: vi.fn(() => Promise.resolve()),
    };
    const { user } = start({}, member, { twoFactor });

    await user.click(await screen.findByRole('button', { name: 'Two-step sign-in' }));
    expect(await screen.findByText('Two-step sign-in is off.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Hello Sam' })).toBeInTheDocument();
  });

  it('without it, the dashboard has no such button', async () => {
    start();

    expect(await screen.findByRole('heading', { name: 'Hello Sam' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Two-step sign-in' })).not.toBeInTheDocument();
  });
});
