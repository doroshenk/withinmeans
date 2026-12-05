import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { AccountsPage } from './AccountsPage';
import type {
  BalancesClient,
  BalancesData,
  HoldingsClient,
  HoldingsData,
  HoldingView,
  UpdateBalanceInput,
} from './accounts/types';
import { holdingsStub } from './holdingsStub';

/** Spec §10 / design/Accounts.png: the household's holdings and brokerage cash. */
const holding = (
  ticker: string,
  payFrequency: HoldingView['payFrequency'],
  shares: number,
  priceCents: number,
): HoldingView => ({
  id: `id-${ticker}`,
  ticker,
  payFrequency,
  sharesMicro: shares,
  priceCents,
  priceUpdatedOn: '2026-11-15',
});

const SEEDED: HoldingsData = {
  today: '2026-11-18',
  cashCents: 15_445,
  holdings: [
    holding('JEPQ', 'monthly', 395_000_000, 5_740),
    holding('STRC', 'daily', 160_000_000, 9_840),
    holding('CONY', 'monthly', 260_000_000, 780),
    holding('QDTE', 'weekly', 320_000_000, 3_120),
    holding('BTCI', 'monthly', 144_665_000, 2_452),
    holding('XDTE', 'weekly', 150_000_000, 4_110),
    holding('EGGY', 'monthly', 149_000_000, 2_095),
    holding('YMAX', 'weekly', 210_000_000, 1_385),
  ],
};

/** A fake API that remembers what it was told, like the real one. */
function fakeClient(initial: HoldingsData = SEEDED, options: { fail?: boolean } = {}) {
  const data = structuredClone(initial);
  const calls = {
    add: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    trade: vi.fn(),
    cash: vi.fn(),
  };
  const settle = <T,>(value: T) =>
    options.fail === true ? Promise.reject(new Error('boom')) : Promise.resolve(value);
  const client: HoldingsClient & BalancesClient = {
    balancesPage: holdingsStub.balancesPage,
    updateBalance: holdingsStub.updateBalance,
    holdingsPage: { query: () => Promise.resolve(structuredClone(data)) },
    addHolding: {
      mutate: async (input) => {
        calls.add(input);
        await settle(null);
        data.holdings.push({
          id: `id-${input.ticker}`,
          ticker: input.ticker,
          payFrequency: input.payFrequency,
          sharesMicro: input.sharesMicro,
          priceCents: input.priceCents,
          priceUpdatedOn: data.today,
        });
        return { id: `id-${input.ticker}` };
      },
    },
    updateHolding: {
      mutate: async (input) => {
        calls.update(input);
        await settle(null);
        const row = data.holdings.find((h) => h.id === input.id);
        if (row === undefined) return {};
        if (input.sharesMicro !== undefined) row.sharesMicro = input.sharesMicro;
        if (input.priceCents !== undefined) {
          row.priceCents = input.priceCents;
          row.priceUpdatedOn = data.today;
        }
        return {};
      },
    },
    removeHolding: {
      mutate: async (input) => {
        calls.remove(input);
        await settle(null);
        data.holdings = data.holdings.filter((h) => h.id !== input.id);
        return {};
      },
    },
    recordShareTrade: {
      mutate: async (input) => {
        calls.trade(input);
        await settle(null);
        const row = data.holdings.find((h) => h.ticker === input.ticker);
        if (row !== undefined) {
          const sign = input.side === 'buy' ? 1 : -1;
          row.sharesMicro += sign * input.sharesMicro;
          if (input.updatePrice === true) row.priceCents = input.priceCents;
        }
        // 4 shares at $7.80 and the like: whole cents are enough for these tests.
        const total = Math.round((input.sharesMicro * input.priceCents) / 1_000_000);
        data.cashCents -= (input.side === 'buy' ? 1 : -1) * total;
        return {};
      },
    },
    saveBrokerageCash: {
      mutate: async (input) => {
        calls.cash(input);
        await settle(null);
        data.cashCents = input.cashCents;
        return {};
      },
    },
  };
  return { client, calls };
}

async function open(client: HoldingsClient & BalancesClient, role: Role = 'owner') {
  const user = userEvent.setup();
  render(
    <RoleProvider role={role}>
      <AccountsPage client={client} />
    </RoleProvider>,
  );
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
  return user;
}

const section = () => screen.getByRole('region', { name: 'Brokerage holdings' });
const table = () => within(section()).getByRole('table', { name: 'Holdings' });
const row = (ticker: string) => within(table()).getByRole('row', { name: new RegExp(ticker) });
const shares = (ticker: string) => within(section()).getByLabelText(`${ticker} shares`);
const price = (ticker: string) => within(section()).getByLabelText(`${ticker} price`);

describe('P3-01 the Accounts page, brokerage holdings (design/Accounts.png)', () => {
  it('shows the page and its brokerage section', async () => {
    await open(fakeClient().client);

    expect(screen.getByRole('heading', { level: 1, name: 'Accounts' })).toBeInTheDocument();
    expect(within(section()).getByRole('heading', { name: 'Brokerage holdings' })).toBeVisible();
  });

  it('Brokerage value = Σ shares × price + cash: $66,171.24 + $154.45 = $66,325.69', async () => {
    await open(fakeClient().client);

    const totals = within(section()).getByLabelText('Brokerage totals');
    expect(totals).toHaveTextContent('Holdings $66,171.24');
    expect(totals).toHaveTextContent('Cash $154.45');
    expect(totals).toHaveTextContent('Total $66,325.69');
  });

  it('lists each holding as the design does: by how it pays, with its value and share', async () => {
    await open(fakeClient().client);

    const names = within(table())
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.textContent?.slice(0, 4));
    expect(names).toEqual(['STRC', 'QDTE', 'XDTE', 'YMAX', 'BTCI', 'CONY', 'EGGY', 'JEPQ', 'Cash']);
    expect(row('STRC')).toHaveTextContent('Daily');
    expect(row('STRC')).toHaveTextContent('$15,744.00');
    expect(row('STRC')).toHaveTextContent('23.8%');
    expect(row('BTCI')).toHaveTextContent('Monthly');
    expect(row('BTCI')).toHaveTextContent('$3,547.19');
    expect(shares('BTCI')).toHaveValue('144.665');
    expect(price('BTCI')).toHaveValue('24.52');
    expect(within(table()).getByRole('row', { name: /^Cash/ })).toHaveTextContent('$154.45');
  });

  it('says how old each price is', async () => {
    await open(fakeClient().client);

    expect(row('CONY')).toHaveTextContent('Updated 3 days ago');
  });

  it('shows the main empty state with no holdings, and still offers to add one', async () => {
    await open(fakeClient({ today: '2026-11-18', holdings: [], cashCents: 0 }).client);

    expect(within(section()).getByText(/No holdings yet/)).toBeVisible();
    expect(within(section()).queryByRole('table')).not.toBeInTheDocument();
    expect(within(section()).getByRole('form', { name: 'Add a holding' })).toBeVisible();
    expect(within(section()).queryByRole('form', { name: 'Record a buy or sell' })).toBeNull();
  });

  it('shows an error when the page cannot load', async () => {
    const { client } = fakeClient();
    render(
      <RoleProvider role="owner">
        <AccountsPage
          client={{ ...client, holdingsPage: { query: () => Promise.reject(new Error('boom')) } }}
        />
      </RoleProvider>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
  });
});

describe('P3-01 fixing a share count or price in the table', () => {
  it('saves a new share count when the box is left, and updates the totals', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.clear(shares('CONY'));
    await user.type(shares('CONY'), '264');
    await user.tab();

    expect(calls.update).toHaveBeenCalledWith({ id: 'id-CONY', sharesMicro: 264_000_000 });
    await waitFor(() => expect(row('CONY')).toHaveTextContent('$2,059.20'));
    expect(within(section()).getByLabelText('Brokerage totals')).toHaveTextContent(
      'Total $66,356.89',
    );
  });

  it('saves a new price, and dates it today', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.clear(price('CONY'));
    await user.type(price('CONY'), '8');
    await user.tab();

    expect(calls.update).toHaveBeenCalledWith({ id: 'id-CONY', priceCents: 800 });
    await waitFor(() => expect(row('CONY')).toHaveTextContent('Updated today'));
    expect(row('CONY')).toHaveTextContent('$2,080.00');
  });

  it('saves nothing when the box is left as it was', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.click(shares('CONY'));
    await user.tab();

    expect(calls.update).not.toHaveBeenCalled();
  });

  it.each([
    ['shares', 'CONY', '1.0000001', 'Enter the number of shares (up to 6 decimals).'],
    ['shares', 'CONY', 'lots', 'Enter the number of shares (up to 6 decimals).'],
    ['price', 'CONY', 'free', 'Enter the price as a dollar amount, like 7.80.'],
    ['price', 'CONY', '-1', 'Enter the price as a dollar amount, like 7.80.'],
  ])(
    'refuses a bad %s (%s %j) and puts the old value back',
    async (kind, ticker, text, message) => {
      const { client, calls } = fakeClient();
      const user = await open(client);
      const box = kind === 'shares' ? shares(ticker) : price(ticker);
      const before = (box as HTMLInputElement).value;

      await user.clear(box);
      await user.type(box, text);
      await user.tab();

      expect(await within(section()).findByRole('alert')).toHaveTextContent(message);
      expect(calls.update).not.toHaveBeenCalled();
      expect(box).toHaveValue(before);
    },
  );

  it('says when a change could not be saved', async () => {
    const user = await open(fakeClient(SEEDED, { fail: true }).client);

    await user.clear(shares('CONY'));
    await user.type(shares('CONY'), '264');
    await user.tab();

    expect(await within(section()).findByRole('alert')).toHaveTextContent('Something went wrong');
  });
});

describe('P3-01 removing a holding', () => {
  it('asks first, then removes it', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.click(screen.getByRole('button', { name: 'Remove CONY' }));
    expect(row('CONY')).toHaveTextContent('Remove CONY from your holdings?');
    expect(calls.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Yes, remove' }));

    expect(calls.remove).toHaveBeenCalledWith({ id: 'id-CONY' });
    await waitFor(() =>
      expect(within(table()).queryByRole('row', { name: /CONY/ })).not.toBeInTheDocument(),
    );
  });

  it('keeps it when asked to', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.click(screen.getByRole('button', { name: 'Remove CONY' }));
    await user.click(screen.getByRole('button', { name: 'Keep it' }));

    expect(calls.remove).not.toHaveBeenCalled();
    expect(row('CONY')).not.toHaveTextContent('from your holdings?');
  });
});

describe('P3-01 adding a holding', () => {
  const form = () => within(section()).getByRole('form', { name: 'Add a holding' });
  const fill = async (user: ReturnType<typeof userEvent.setup>, over: Record<string, string>) => {
    const values = { Ticker: 'jepi', Shares: '25.5', 'Current price': '56.10', ...over };
    for (const [label, value] of Object.entries(values)) {
      await user.clear(within(form()).getByLabelText(label));
      if (value !== '') await user.type(within(form()).getByLabelText(label), value);
    }
  };

  it('Ticker 1–6 letters, stored upper case: adds it with how it pays', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await fill(user, {});
    await user.selectOptions(within(form()).getByLabelText('Pays'), 'weekly');
    await user.click(within(form()).getByRole('button', { name: 'Add holding' }));

    expect(calls.add).toHaveBeenCalledWith({
      ticker: 'JEPI',
      payFrequency: 'weekly',
      sharesMicro: 25_500_000,
      priceCents: 5_610,
    });
    await waitFor(() => expect(row('JEPI')).toHaveTextContent('Weekly'));
    expect(within(form()).getByLabelText('Ticker')).toHaveValue('');
  });

  it.each([
    [{ Ticker: 'TOOLONGX' }, 'Enter a ticker of 1 to 6 letters.'],
    [{ Ticker: 'AB1' }, 'Enter a ticker of 1 to 6 letters.'],
    [{ Ticker: '' }, 'Enter a ticker of 1 to 6 letters.'],
    [{ Shares: '1.5555555' }, 'Enter the number of shares (up to 6 decimals).'],
    [{ Shares: '' }, 'Enter the number of shares (up to 6 decimals).'],
    [{ 'Current price': 'free' }, 'Enter the price as a dollar amount, like 7.80.'],
  ])('refuses %o with a message', async (over, message) => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await fill(user, over);
    await user.click(within(form()).getByRole('button', { name: 'Add holding' }));

    expect(within(form()).getByRole('alert')).toHaveTextContent(message);
    expect(calls.add).not.toHaveBeenCalled();
  });

  it('says when a ticker is already held', async () => {
    const { client } = fakeClient();
    const rejecting: HoldingsClient & BalancesClient = {
      ...client,
      addHolding: {
        mutate: () => {
          const error = Object.assign(new Error('CONY is already in your holdings.'), {
            name: 'TRPCClientError',
            data: { code: 'CONFLICT' },
          });
          return Promise.reject(error);
        },
      },
    };
    const user = await open(rejecting);

    await fill(user, { Ticker: 'cony' });
    await user.click(within(form()).getByRole('button', { name: 'Add holding' }));

    expect(await within(form()).findByRole('alert')).toHaveTextContent(
      'CONY is already in your holdings.',
    );
  });
});

describe('P3-01 recording a buy or sell (design/Accounts.png)', () => {
  const form = () => within(section()).getByRole('form', { name: 'Record a buy or sell' });
  const field = (label: string) => within(form()).getByLabelText(label);

  it('offers each holding with its shares, and today’s date', async () => {
    await open(fakeClient().client);

    const options = within(field('Ticker')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toContain('CONY · 260 shares');
    expect(field('Date')).toHaveValue('2026-11-18');
    expect(within(form()).getByRole('radio', { name: 'Buy' })).toBeChecked();
    expect(field('Also use this as the ticker’s current price')).toBeChecked();
  });

  it('A buy changes shares and cash: previews 260 → 264 shares and $154.45 → $123.25', async () => {
    const user = await open(fakeClient().client);

    await user.selectOptions(field('Ticker'), 'CONY');
    await user.clear(field('Shares'));
    await user.type(field('Shares'), '4');
    await user.clear(field('Price per share'));
    await user.type(field('Price per share'), '7.80');

    expect(form()).toHaveTextContent(
      'Cost $31.20 · brokerage cash $154.45 → $123.25 · CONY 260 → 264 shares',
    );
  });

  it('starts the price from the holding’s current one', async () => {
    const user = await open(fakeClient().client);

    await user.selectOptions(field('Ticker'), 'CONY');

    expect(field('Price per share')).toHaveValue('7.80');
  });

  it('A buy above available cash shows a warning, and can still be saved', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);
    await user.selectOptions(field('Ticker'), 'CONY');
    await user.clear(field('Shares'));
    await user.type(field('Shares'), '25');

    expect(within(form()).getByRole('alert')).toHaveTextContent(
      'This buy costs $40.55 more than the $154.45 cash in brokerage.',
    );
    await user.click(within(form()).getByRole('button', { name: 'Save trade' }));

    expect(calls.trade).toHaveBeenCalledOnce();
  });

  it('saves the trade, then shows the new shares, cash and a confirmation', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);
    await user.selectOptions(field('Ticker'), 'CONY');
    await user.clear(field('Shares'));
    await user.type(field('Shares'), '4');

    await user.click(within(form()).getByRole('button', { name: 'Save trade' }));

    expect(calls.trade).toHaveBeenCalledWith({
      ticker: 'CONY',
      side: 'buy',
      date: '2026-11-18',
      sharesMicro: 4_000_000,
      priceCents: 780,
      updatePrice: true,
    });
    expect(await within(section()).findByRole('status')).toHaveTextContent(
      'Recorded the buy of 4 CONY.',
    );
    await waitFor(() => expect(shares('CONY')).toHaveValue('264'));
    expect(within(section()).getByLabelText('Brokerage totals')).toHaveTextContent('Cash $123.25');
  });

  it('can leave the current price as it is', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);
    await user.selectOptions(field('Ticker'), 'CONY');
    await user.clear(field('Shares'));
    await user.type(field('Shares'), '4');

    await user.click(field('Also use this as the ticker’s current price'));
    await user.click(within(form()).getByRole('button', { name: 'Save trade' }));

    expect(calls.trade).toHaveBeenCalledWith(expect.objectContaining({ updatePrice: false }));
  });

  it('a sell brings cash in: previews the proceeds', async () => {
    const user = await open(fakeClient().client);

    await user.click(within(form()).getByRole('radio', { name: 'Sell' }));
    await user.selectOptions(field('Ticker'), 'CONY');
    await user.clear(field('Shares'));
    await user.type(field('Shares'), '10');

    expect(form()).toHaveTextContent(
      'Proceeds $78.00 · brokerage cash $154.45 → $232.45 · CONY 260 → 250 shares',
    );
  });

  it('refuses to sell more than is owned, without calling the server', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);
    await user.click(within(form()).getByRole('radio', { name: 'Sell' }));
    await user.selectOptions(field('Ticker'), 'CONY');
    await user.clear(field('Shares'));
    await user.type(field('Shares'), '261');

    expect(within(form()).getByRole('alert')).toHaveTextContent('You only own 260 shares of CONY.');
    await user.click(within(form()).getByRole('button', { name: 'Save trade' }));

    expect(calls.trade).not.toHaveBeenCalled();
  });

  it.each([
    [{ Shares: '' }, 'Enter the number of shares (up to 6 decimals).'],
    [{ Shares: '0' }, 'Enter the number of shares.'],
    [{ 'Price per share': '0' }, 'Enter the price per share.'],
    [{ Date: '' }, 'Pick the date of the trade.'],
  ])('checks the form: %o', async (over, message) => {
    const { client, calls } = fakeClient();
    const user = await open(client);
    await user.selectOptions(field('Ticker'), 'CONY');
    const values = { Shares: '4', 'Price per share': '7.80', Date: '2026-11-18', ...over };
    for (const [label, value] of Object.entries(values)) {
      await user.clear(field(label));
      if (value !== '') await user.type(field(label), value);
    }

    await user.click(within(form()).getByRole('button', { name: 'Save trade' }));

    expect(within(form()).getByRole('alert')).toHaveTextContent(message);
    expect(calls.trade).not.toHaveBeenCalled();
  });

  it('asks for a ticker first', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.click(within(form()).getByRole('button', { name: 'Save trade' }));

    expect(within(form()).getByRole('alert')).toHaveTextContent('Pick a ticker.');
    expect(calls.trade).not.toHaveBeenCalled();
  });

  it('says when saving fails, and keeps what was typed', async () => {
    const user = await open(fakeClient(SEEDED, { fail: true }).client);
    await user.selectOptions(field('Ticker'), 'CONY');
    await user.clear(field('Shares'));
    await user.type(field('Shares'), '4');

    await user.click(within(form()).getByRole('button', { name: 'Save trade' }));

    expect(await within(form()).findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(field('Shares')).toHaveValue('4');
  });
});

describe('P3-01 view-only members (T21)', () => {
  it('see the holdings and totals, with no way to change them', async () => {
    await open(fakeClient().client, 'view');

    expect(within(section()).getByLabelText('Brokerage totals')).toHaveTextContent('$66,325.69');
    expect(row('CONY')).toHaveTextContent('260');
    expect(row('CONY')).toHaveTextContent('$7.80');
    expect(within(section()).queryAllByRole('textbox')).toEqual([]);
    expect(within(section()).queryByRole('form')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
  });
});

describe('P3-11 Update a balance', () => {
  const BALANCES: BalancesData = {
    today: '2026-11-18',
    accounts: [
      {
        id: 'a-checking',
        name: 'Everyday checking',
        type: 'checking',
        balanceCents: 124_692,
        balanceDate: '2026-11-15',
      },
      {
        id: 'a-savings',
        name: 'High-yield savings',
        type: 'savings',
        balanceCents: null,
        balanceDate: null,
      },
    ],
  };

  function openBalances(role: Role = 'owner', data: BalancesData = BALANCES) {
    const saved = structuredClone(data);
    const update = vi.fn();
    const client = {
      ...fakeClient().client,
      balancesPage: { query: () => Promise.resolve(structuredClone(saved)) },
      updateBalance: {
        mutate: (input: UpdateBalanceInput) => {
          update(input);
          const account = saved.accounts.find((one) => one.id === input.accountId);
          if (account) {
            account.balanceCents = input.balanceCents;
            account.balanceDate = input.date;
          }
          return Promise.resolve({});
        },
      },
    };
    render(
      <RoleProvider role={role}>
        <AccountsPage client={client} />
      </RoleProvider>,
    );
    return { update, user: userEvent.setup() };
  }

  const form = () => screen.findByRole('form', { name: 'Update a balance' });

  it('saves the new balance as of today, and shows it as the last one entered', async () => {
    const { update, user } = openBalances();
    const f = within(await form());
    expect(f.getByText('Last entered Sun, Nov 15: $1,246.92')).toBeInTheDocument();

    await user.type(f.getByLabelText('Balance in the bank app'), '1,140.12');
    await user.click(f.getByRole('button', { name: 'Save balance' }));

    expect(update).toHaveBeenCalledWith({
      accountId: 'a-checking',
      date: '2026-11-18',
      balanceCents: 114_012,
    });
    expect(await screen.findByText('Last entered Wed, Nov 18: $1,140.12')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Saved Everyday checking’s balance.');
    expect(f.getByLabelText('Balance in the bank app')).toHaveValue('');
  });

  it('says what is wrong without saving', async () => {
    const { update, user } = openBalances();
    const f = within(await form());

    await user.click(f.getByRole('button', { name: 'Save balance' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter the balance.');
    expect(update).not.toHaveBeenCalled();
  });

  it('switches account', async () => {
    const { user } = openBalances();
    const f = within(await form());

    await user.selectOptions(f.getByLabelText('Account'), 'a-savings');

    expect(f.getByText('No balance entered yet.')).toBeInTheDocument();
  });

  it('says when there is no account to update', async () => {
    openBalances('owner', { today: '2026-11-18', accounts: [] });

    expect(
      await screen.findByText('No checking, savings or cash account yet.'),
    ).toBeInTheDocument();
  });

  it('T21: a view-only member has no form', async () => {
    openBalances('view');
    await screen.findByRole('heading', { name: 'Brokerage holdings' });

    expect(screen.queryByRole('form', { name: 'Update a balance' })).not.toBeInTheDocument();
  });
});
