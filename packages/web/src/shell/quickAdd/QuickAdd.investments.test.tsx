import type { IncomeData } from '@withinmeans/domain';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AccountsPage } from '../../pages/AccountsPage';
import type { BalancesData, HoldingsData } from '../../pages/accounts/types';
import { billsPageStub } from '../../pages/billsPageStub';
import { accountsStub } from '../../pages/accountsStub';
import { holdingsStub } from '../../pages/holdingsStub';
import { IncomePage } from '../../pages/IncomePage';
import { novemberIncome } from '../../pages/incomeFixture';
import { emptyIncome, incomeStub } from '../../pages/incomeStub';
import { otherIncomeStub } from '../../pages/otherIncomeStub';
import { paychecksPageStub } from '../../pages/paychecksPageStub';
import { RoleProvider } from '../../permissions';
import { Shell } from '../Shell';
import { QuickAddProvider } from './context';
import type { QuickAddClient } from './types';

const HOLDINGS: HoldingsData = {
  today: '2026-11-18',
  cashCents: 15_445,
  holdings: [
    {
      id: 'h-cony',
      ticker: 'CONY',
      payFrequency: 'monthly',
      sharesMicro: 260_000_000,
      priceCents: 780,
      priceUpdatedOn: '2026-11-15',
    },
  ],
};

const BALANCES: BalancesData = {
  today: '2026-11-18',
  accounts: [
    {
      id: 'a-checking',
      name: 'Everyday checking',
      type: 'checking',
      balanceCents: 124_692,
      balanceDate: '2026-11-15',
      isPrimaryChecking: true,
      // What was logged since explains the balance these tests type, so there is no gap.
      sinceCents: -10_680,
    },
  ],
  categories: [],
};

function fakeClient(options: { income?: IncomeData; holdings?: HoldingsData } = {}) {
  const calls = {
    dividend: vi.fn(),
    removeDividend: vi.fn(),
    option: vi.fn(),
    removeOption: vi.fn(),
    trade: vi.fn(),
    balance: vi.fn(),
  };
  const record =
    (spy: (input: unknown) => void, result: unknown = {}) =>
    (input: unknown) => {
      spy(input);
      return Promise.resolve(result);
    };
  const client = {
    ...billsPageStub,
    ...paychecksPageStub,
    ...otherIncomeStub,
    ...incomeStub,
    ...holdingsStub,
    ...accountsStub,
    incomePage: { query: () => Promise.resolve(options.income ?? novemberIncome) },
    holdingsPage: { query: () => Promise.resolve(options.holdings ?? HOLDINGS) },
    balancesPage: { query: () => Promise.resolve(BALANCES) },
    logDividend: { mutate: record(calls.dividend, { id: 'new-dividend' }) },
    removeDividend: { mutate: record(calls.removeDividend) },
    logOptionTrade: { mutate: record(calls.option, { id: 'new-option' }) },
    removeOptionTrade: { mutate: record(calls.removeOption) },
    recordShareTrade: { mutate: record(calls.trade) },
    updateBalance: { mutate: record(calls.balance) },
  } satisfies QuickAddClient;
  return { client, calls };
}

type Client = ReturnType<typeof fakeClient>['client'];
type Spy = keyof ReturnType<typeof fakeClient>['calls'];

const dialog = () => screen.getByRole('dialog', { name: 'Add' });
const loaded = () => waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
const typeButton = (name: RegExp) =>
  within(screen.getByRole('group', { name: 'What are you adding?' })).getByRole('button', { name });

async function openAdd(client: QuickAddClient, type: RegExp) {
  const onView = vi.fn();
  const user = userEvent.setup();
  render(
    <QuickAddProvider client={client} onView={onView}>
      <RoleProvider role="owner">
        <Shell route="dashboard" onNavigate={() => {}}>
          <p>page body</p>
        </Shell>
      </RoleProvider>
    </QuickAddProvider>,
  );
  await user.click(screen.getByRole('button', { name: '+ Add' }));
  await loaded();
  await user.click(typeButton(type));
  await loaded();
  return { user, onView };
}

const fill = {
  dividend: async (user: UserEvent) => {
    const f = within(screen.getByRole('form', { name: 'Log a payment' }));
    await user.selectOptions(f.getByLabelText('Ticker'), 'CONY');
    await user.type(f.getByLabelText('Amount'), '4.09');
    await user.click(f.getByRole('button', { name: 'Save payment' }));
  },
  option: async (user: UserEvent) => {
    const f = within(screen.getByRole('form', { name: 'Log a trade' }));
    await user.type(f.getByLabelText('Ticker'), 'amd');
    await user.type(f.getByLabelText('Strike'), '220');
    await user.type(f.getByLabelText('Expiration'), '2026-11-27');
    await user.type(f.getByLabelText('Premium collected'), '180');
    await user.click(f.getByRole('button', { name: 'Save trade' }));
  },
  trade: async (user: UserEvent) => {
    const f = within(screen.getByRole('form', { name: 'Record a buy or sell' }));
    await user.selectOptions(f.getByLabelText('Ticker'), 'CONY');
    await user.type(f.getByLabelText('Shares'), '4');
    await user.click(f.getByRole('button', { name: 'Save trade' }));
  },
  balance: async (user: UserEvent) => {
    const f = within(screen.getByRole('form', { name: 'Update a balance' }));
    await user.type(f.getByLabelText('Balance in the bank app'), '1140.12');
    await user.click(f.getByRole('button', { name: 'Save balance' }));
  },
};

/** What the page form sends. */
async function fromPage(
  page: (client: Client) => React.ReactNode,
  open: (user: UserEvent) => Promise<void>,
  spy: Spy,
) {
  const { client, calls } = fakeClient();
  const user = userEvent.setup();
  const view = render(<RoleProvider role="owner">{page(client)}</RoleProvider>);
  await loaded();
  await open(user);
  view.unmount();
  expect(calls[spy]).toHaveBeenCalledOnce();
  return calls[spy].mock.calls[0]?.[0] as unknown;
}

const CASES = [
  {
    name: 'dividend',
    type: /^Dividend/,
    spy: 'dividend',
    page: (client: Client) => <IncomePage client={client} />,
    onPage: async (user: UserEvent) => {
      await user.click(screen.getByRole('tab', { name: 'Monthly dividends' }));
      await fill.dividend(user);
    },
    inQuickAdd: fill.dividend,
    sent: { ticker: 'CONY', date: '2026-11-18', amountCents: 409 },
    landed: 'Saved CONY dividend to Investment income, week 3 of November 2026.',
    entry: 'CONY dividend',
    detail: 'Investment income · Monthly · Wed, Nov 18',
    amount: '$4.09',
    view: ['investment-income', '2026-11', 'monthly'],
  },
  {
    name: 'options premium',
    type: /^Options premium/,
    spy: 'option',
    page: (client: Client) => <IncomePage client={client} />,
    onPage: async (user: UserEvent) => {
      await user.click(screen.getByRole('button', { name: '+ Log income' }));
      await fill.option(user);
    },
    inQuickAdd: fill.option,
    sent: {
      ticker: 'AMD',
      kind: 'put',
      strikeCents: 22_000,
      expiration: '2026-11-27',
      contracts: 1,
      openDate: '2026-11-18',
      premiumCents: 18_000,
    },
    landed: 'Saved AMD put to Investment income, week 3 of November 2026.',
    entry: 'AMD put',
    detail: 'Investment income · Options · Wed, Nov 18',
    amount: '$180.00',
    view: ['investment-income', '2026-11', 'options'],
  },
  {
    name: 'buy or sell shares',
    type: /^Buy or sell shares/,
    spy: 'trade',
    page: (client: Client) => <AccountsPage client={client} />,
    onPage: fill.trade,
    inQuickAdd: fill.trade,
    sent: {
      ticker: 'CONY',
      side: 'buy',
      date: '2026-11-18',
      sharesMicro: 4_000_000,
      priceCents: 780,
      updatePrice: true,
    },
    landed: 'Saved CONY buy to Accounts, week 3 of November 2026.',
    entry: 'CONY buy',
    detail: 'Accounts · Wed, Nov 18',
    amount: '$31.20',
    view: ['accounts', '2026-11'],
  },
  {
    name: 'account balance',
    type: /^Account balance/,
    spy: 'balance',
    page: (client: Client) => <AccountsPage client={client} />,
    onPage: fill.balance,
    inQuickAdd: fill.balance,
    sent: { accountId: 'a-checking', date: '2026-11-18', balanceCents: 114_012 },
    landed: 'Saved Everyday checking balance to Accounts, week 3 of November 2026.',
    entry: 'Everyday checking balance',
    detail: 'Accounts · Wed, Nov 18',
    amount: '$1,140.12',
    view: ['accounts', '2026-11'],
  },
] as const;

describe('P3-11 Each type saves the same record as its page form and reports where it landed', () => {
  it.each(CASES)('$name', async (c) => {
    const page = await fromPage(c.page, c.onPage, c.spy);
    const { client, calls } = fakeClient();
    const { user, onView } = await openAdd(client, c.type);

    await c.inQuickAdd(user);

    expect(page).toEqual(c.sent);
    expect(calls[c.spy]).toHaveBeenCalledOnce();
    expect(calls[c.spy].mock.calls[0]?.[0]).toEqual(page);
    expect(await within(dialog()).findByText(c.landed)).toHaveAttribute('role', 'status');
    const entry = within(dialog()).getByRole('listitem', { name: c.entry });
    expect(entry).toHaveTextContent(c.detail);
    expect(entry).toHaveTextContent(c.amount);

    await user.click(within(entry).getByRole('button', { name: `View ${c.entry}` }));
    expect(onView).toHaveBeenCalledWith(...c.view);
  });
});

describe('P3-11 Undo', () => {
  it.each([
    [/^Dividend/, 'dividend', 'removeDividend', 'CONY dividend', 'new-dividend'],
    [/^Options premium/, 'option', 'removeOption', 'AMD put', 'new-option'],
  ] as const)('%s can be taken back', async (type, kind, spy, name, id) => {
    const { client, calls } = fakeClient();
    const { user } = await openAdd(client, type);
    await fill[kind](user);

    await user.click(await within(dialog()).findByRole('button', { name: `Undo ${name}` }));

    expect(calls[spy]).toHaveBeenCalledWith({ id });
  });

  it.each([
    [/^Buy or sell shares/, 'trade', 'CONY buy'],
    [/^Account balance/, 'balance', 'Everyday checking balance'],
  ] as const)('%s has no Undo', async (type, kind, name) => {
    const { user } = await openAdd(fakeClient().client, type);
    await fill[kind](user);

    const entry = await within(dialog()).findByRole('listitem', { name });
    expect(within(entry).queryByRole('button', { name: /^Undo/ })).not.toBeInTheDocument();
  });
});

describe('P3-11 the forms in Quick Add', () => {
  it('says where a dividend will go, by its ticker’s tab', async () => {
    const { user } = await openAdd(fakeClient().client, /^Dividend/);

    await user.selectOptions(within(dialog()).getByLabelText('Ticker'), 'CONY');

    expect(
      within(dialog()).getByText('Goes to Investment income · Week 3 (Wed, Nov 18) · Monthly'),
    ).toBeInTheDocument();
  });

  it('says where a trade, a share trade and a balance will go', async () => {
    const { user } = await openAdd(fakeClient().client, /^Options premium/);
    expect(
      within(dialog()).getByText('Goes to Investment income · Week 3 (Wed, Nov 18) · Options'),
    ).toBeInTheDocument();

    for (const type of [/^Buy or sell shares/, /^Account balance/]) {
      await user.click(typeButton(type));
      await loaded();
      expect(
        within(dialog()).getByText('Goes to Accounts · Week 3 (Wed, Nov 18)'),
      ).toBeInTheDocument();
    }
  });

  it.each([
    [/^Dividend/, 'No ticker that pays yet.'],
    [/^Buy or sell shares/, 'No holdings yet.'],
  ])('%s says what is missing, and leads to the page that adds it', async (type, text) => {
    const { client } = fakeClient({
      income: emptyIncome,
      holdings: { ...HOLDINGS, holdings: [] },
    });
    const { user, onView } = await openAdd(client, type);
    expect(within(dialog()).getByText(text, { exact: false })).toBeInTheDocument();

    await user.click(within(dialog()).getByRole('link', { name: 'Add one on Accounts' }));

    expect(onView).toHaveBeenCalledWith('accounts', undefined);
  });

  it('P4-03: a refused difference is worked out again from what is there now', async () => {
    const { client } = fakeClient();
    let since = -9_200;
    const balancesPage = () =>
      Promise.resolve({
        ...BALANCES,
        categories: [{ id: 'c-home', name: 'Home' }],
        accounts: BALANCES.accounts.map((a) => ({ ...a, sinceCents: since })),
      });
    const refuse = () => {
      since = -10_000;
      return Promise.reject(new Error('changed'));
    };
    const { user } = await openAdd(
      { ...client, balancesPage: { query: balancesPage }, updateBalance: { mutate: refuse } },
      /^Account balance/,
    );
    const f = within(screen.getByRole('form', { name: 'Update a balance' }));
    await user.type(f.getByLabelText('Balance in the bank app'), '1140.12');

    await user.click(f.getByRole('button', { name: 'Log $14.80 as a one-time bill' }));

    expect(
      await f.findByRole('button', { name: 'Log $6.80 as a one-time bill' }),
    ).toBeInTheDocument();
  });

  it('says when there is no account to update', async () => {
    const { client } = fakeClient();
    await openAdd(
      { ...client, balancesPage: { query: () => Promise.resolve({ ...BALANCES, accounts: [] }) } },
      /^Account balance/,
    );

    expect(
      within(dialog()).getByText('No checking, savings or cash account yet.'),
    ).toBeInTheDocument();
  });
});
