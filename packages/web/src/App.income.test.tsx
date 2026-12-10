import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { AuthClient } from './auth/types';
import { accountsStub } from './pages/accountsStub';
import { billsPageStub } from './pages/billsPageStub';
import { cardsStub } from './pages/cardsStub';
import { categoriesStub } from './pages/categoriesStub';
import type { MeResult } from './pages/Hello';
import { holdingsStub } from './pages/holdingsStub';
import { novemberIncome } from './pages/incomeFixture';
import { emptyIncome, incomeStub } from './pages/incomeStub';
import { dashboardStub } from './pages/dashboardStub';
import type { IncomeClient } from './pages/investing/types';
import { otherIncomeStub } from './pages/otherIncomeStub';
import { paychecksPageStub } from './pages/paychecksPageStub';
import { paychecksStub } from './pages/paychecksStub';
import { recurringBillsStub } from './pages/recurringBillsStub';
import { splitsStub } from './pages/splitsStub';
import { startMonthStub } from './pages/startMonthStub';
import { emptyWeek } from './pages/weekStub';
import { welcomeStub } from './pages/welcomeStub';

const member: MeResult = {
  user: { name: 'Sam', email: 'sam@example.com' },
  household: { name: 'The Examples', role: 'owner' },
};

function start(income: Partial<IncomeClient> = {}, me: MeResult = member) {
  const auth: AuthClient = {
    signIn: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(),
    forgotPassword: vi.fn(() => Promise.resolve()),
    resetPassword: vi.fn(() => Promise.resolve()),
    getAccessToken: vi.fn(() => Promise.resolve('token')),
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
  render(<App auth={auth} createClient={() => client} />);
  return userEvent.setup();
}

const nav = () => screen.getByRole('navigation', { name: 'Main' });
const card = () => screen.getByRole('region', { name: "This week's money moves" });

async function onRecurring(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('heading', { name: 'Hello Sam' });
  await user.click(within(nav()).getByRole('link', { name: 'Recurring bills' }));
  await screen.findByRole('heading', { level: 1, name: 'Recurring bills' });
}

describe('P3-09 the sidebar money-moves card', () => {
  it('Sidebar card shows "{done} of 4 done · ${total} ready to move" for the current week', async () => {
    const user = start({ incomePage: { query: () => Promise.resolve(novemberIncome) } });
    await onRecurring(user);

    expect(await within(card()).findByText('Week 3 · Nov 15 – 21')).toBeInTheDocument();
    expect(card()).toHaveTextContent('0 of 4 done · $277.14 ready to move');
  });

  // F-02: this week's moves are on Weekly allocation now (was Investment income).
  it('goes to this week on the Weekly allocation page', async () => {
    const user = start({ incomePage: { query: () => Promise.resolve(novemberIncome) } });
    await onRecurring(user);

    await user.click(await within(card()).findByRole('link', { name: 'Go to this week →' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'November 2026' }),
    ).toBeInTheDocument();
    expect(within(nav()).getByRole('link', { name: 'Weekly allocation' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('counts a move as soon as it is checked off on the page', async () => {
    let data = novemberIncome;
    const user = start({
      incomePage: { query: () => Promise.resolve(data) },
      checkOffMove: {
        mutate: () => {
          data = {
            ...data,
            moves: [...data.moves, { week: 3, bucket: 'savings', movedCents: 7_176 }],
          };
          return Promise.resolve({});
        },
      },
    });
    await onRecurring(user);
    // F-02: the moves are on Weekly allocation (was Investment income).
    await user.click(within(nav()).getByRole('link', { name: 'Weekly allocation' }));

    await user.click(
      await screen.findByRole('checkbox', { name: 'Done: Long-term savings, week 3' }),
    );

    expect(await within(card()).findByText('$205.38')).toBeInTheDocument();
    expect(card()).toHaveTextContent('1 of 4 done · $205.38 ready to move');
  });

  it('says there is nothing to move yet', async () => {
    const user = start({
      incomePage: {
        query: () => Promise.resolve({ ...emptyIncome, settings: novemberIncome.settings }),
      },
    });
    await onRecurring(user);

    expect(await within(card()).findByText('Nothing to move yet')).toBeInTheDocument();
    expect(within(card()).getByRole('link', { name: 'Log income →' })).toBeInTheDocument();
  });

  it('says when it cannot load', async () => {
    const user = start({ incomePage: { query: () => Promise.reject(new Error('boom')) } });
    await onRecurring(user);

    expect(await within(card()).findByText('Couldn’t load your moves.')).toBeInTheDocument();
  });
});

describe('P3-09 review findings: the sidebar card', () => {
  it('reads again once the first splits are saved', async () => {
    let data = { ...novemberIncome, settings: [] as typeof novemberIncome.settings, moves: [] };
    const user = start({
      incomePage: { query: () => Promise.resolve(data) },
      saveSplits: {
        mutate: () => {
          data = { ...data, settings: novemberIncome.settings };
          return Promise.resolve({});
        },
      },
    } as Partial<IncomeClient>);
    await screen.findByRole('heading', { name: 'Hello Sam' });
    await user.click(within(nav()).getByRole('link', { name: 'Allocation settings' }));
    expect(await within(card()).findByText('Set your splits to see your moves.')).toBeVisible();

    await user.click(await screen.findByRole('button', { name: 'Save splits' }));

    expect(await within(card()).findByText('Week 3 · Nov 15 – 21')).toBeInTheDocument();
  });

  it('gives a view-only member no prompt to log anything', async () => {
    const user = start(
      { incomePage: { query: () => Promise.resolve(emptyIncome) } },
      { ...member, household: { name: 'The Examples', role: 'view' } },
    );
    await onRecurring(user);

    expect(await within(card()).findByText('Nothing to move yet')).toBeInTheDocument();
    expect(within(card()).queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('P6-04 Home to the phone’s Money moves', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('"Open" on this week’s moves opens the screen, and the Income tab the page', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 767px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const user = start({
      incomePage: { query: () => Promise.resolve(novemberIncome) },
      weekPage: { query: () => Promise.resolve({ ...emptyWeek, income: novemberIncome }) },
    } as Partial<IncomeClient>);

    await user.click(await screen.findByRole('button', { name: 'Open Week 3 money moves' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Money moves' }),
    ).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('navigation', { name: 'Tabs' })).getByRole('button', {
        name: 'Income',
      }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'November 2026' }),
    ).toBeInTheDocument();
  });
});

describe('F-02 Weekly allocation in the app', () => {
  it('the sidebar item opens it on this month, with the moves; Investment income has none', async () => {
    const user = start({ incomePage: { query: () => Promise.resolve(novemberIncome) } });
    await screen.findByRole('heading', { name: 'Hello Sam' });

    await user.click(within(nav()).getByRole('link', { name: 'Weekly allocation' }));
    expect(
      await screen.findByRole('region', { name: 'November money moves, week by week' }),
    ).toBeInTheDocument();
    expect(within(nav()).getByRole('link', { name: 'Weekly allocation' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(within(nav()).getByRole('link', { name: 'Investment income' }));
    await screen.findByRole('tablist', { name: 'Kind of income' });
    expect(
      screen.queryByRole('region', { name: /money moves, week by week/ }),
    ).not.toBeInTheDocument();
  });

  it('Bills’ "See this month’s money moves" opens Weekly allocation', async () => {
    const user = start({
      incomePage: { query: () => Promise.resolve(novemberIncome) },
      // The link shows once money has come in or moved (as in App.bills.test.tsx).
      billsPage: {
        query: async () => ({
          ...(await billsPageStub.billsPage.query({})),
          checkingMovedCents: 35_805,
          investmentIncomeCents: 191_318,
        }),
      },
    } as Partial<IncomeClient>);
    await screen.findByRole('heading', { name: 'Hello Sam' });
    await user.click(within(nav()).getByRole('link', { name: 'Bills & cash flow' }));

    await user.click(await screen.findByRole('link', { name: 'See this month’s money moves →' }));

    expect(
      await screen.findByRole('region', { name: 'November money moves, week by week' }),
    ).toBeInTheDocument();
    expect(within(nav()).getByRole('link', { name: 'Weekly allocation' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
