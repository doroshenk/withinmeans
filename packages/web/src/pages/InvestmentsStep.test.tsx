import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { InvestmentsStep } from './InvestmentsStep';
import type { HoldingsClient, HoldingsData } from './accounts/types';

const DATA: HoldingsData = {
  today: '2026-11-18',
  cashCents: 15_445,
  holdings: [
    {
      id: 'h-cony',
      ticker: 'CONY',
      payFrequency: 'monthly',
      sharesMicro: 260_000_000,
      priceCents: 780,
      priceUpdatedOn: '2026-11-18',
    },
    {
      id: 'h-strc',
      ticker: 'STRC',
      payFrequency: 'daily',
      sharesMicro: 144_665_000,
      priceCents: 9_840,
      priceUpdatedOn: '2026-11-18',
    },
  ],
};

function fakeClient(initial: HoldingsData = DATA, options: { failAdd?: boolean } = {}) {
  const data = structuredClone(initial);
  const calls = { add: vi.fn(), remove: vi.fn(), cash: vi.fn() };
  const client: HoldingsClient = {
    holdingsPage: { query: () => Promise.resolve(structuredClone(data)) },
    addHolding: {
      mutate: async (input) => {
        calls.add(input);
        if (options.failAdd === true) throw new Error('boom');
        data.holdings.push({ id: `h-${input.ticker}`, priceUpdatedOn: data.today, ...input });
        return { id: `h-${input.ticker}` };
      },
    },
    updateHolding: { mutate: () => Promise.resolve({}) },
    removeHolding: {
      mutate: (input) => {
        calls.remove(input);
        data.holdings = data.holdings.filter((h) => h.id !== input.id);
        return Promise.resolve({});
      },
    },
    recordShareTrade: { mutate: () => Promise.resolve({}) },
    saveBrokerageCash: {
      mutate: (input) => {
        calls.cash(input);
        data.cashCents = input.cashCents;
        return Promise.resolve({});
      },
    },
  };
  return { client, calls };
}

async function open(client: HoldingsClient, role: Role = 'owner') {
  render(
    <RoleProvider role={role}>
      <InvestmentsStep client={client} />
    </RoleProvider>,
  );
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
  return userEvent.setup();
}

const list = () => screen.getByRole('list', { name: 'Holdings' });
const form = () => screen.getByRole('form', { name: 'Add a holding' });
const cash = () => screen.getByRole('textbox', { name: 'Brokerage cash' });

describe('P3-01 setup step 7: investments (spec §3)', () => {
  it('lists the holdings with how they pay, their shares and their price', async () => {
    await open(fakeClient().client);

    const items = within(list()).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('CONY');
    expect(items[0]).toHaveTextContent('Monthly');
    expect(items[0]).toHaveTextContent('260 shares');
    expect(items[0]).toHaveTextContent('$7.80');
    expect(items[1]).toHaveTextContent('STRC');
    expect(items[1]).toHaveTextContent('144.665 shares');
  });

  it('says there are none yet, and what to add', async () => {
    await open(fakeClient({ today: '2026-11-18', holdings: [], cashCents: 0 }).client);

    expect(screen.getByText(/No holdings yet/)).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Holdings' })).not.toBeInTheDocument();
  });

  it('shows an error when it cannot load', async () => {
    const { client } = fakeClient();
    render(
      <RoleProvider role="owner">
        <InvestmentsStep
          client={{ ...client, holdingsPage: { query: () => Promise.reject(new Error('boom')) } }}
        />
      </RoleProvider>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  });

  it('Ticker 1–6 letters, stored upper case: adds a holding', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.type(within(form()).getByLabelText('Ticker'), 'jepi');
    await user.selectOptions(within(form()).getByLabelText('Pays'), 'weekly');
    await user.type(within(form()).getByLabelText('Shares'), '25.5');
    await user.type(within(form()).getByLabelText('Current price'), '56.10');
    await user.click(within(form()).getByRole('button', { name: 'Add holding' }));

    expect(calls.add).toHaveBeenCalledWith({
      ticker: 'JEPI',
      payFrequency: 'weekly',
      sharesMicro: 25_500_000,
      priceCents: 5_610,
    });
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(3));
    expect(within(form()).getByLabelText('Ticker')).toHaveValue('');
  });

  it.each([
    [{ Ticker: 'AB1' }, 'Enter a ticker of 1 to 6 letters.'],
    [{ Shares: 'many' }, 'Enter the number of shares (up to 6 decimals).'],
    [{ 'Current price': '' }, 'Enter the price as a dollar amount, like 7.80.'],
  ])('refuses %o with a message', async (over, message) => {
    const { client, calls } = fakeClient();
    const user = await open(client);
    const values = { Ticker: 'JEPI', Shares: '5', 'Current price': '56.10', ...over };
    for (const [label, value] of Object.entries(values)) {
      if (value !== '') await user.type(within(form()).getByLabelText(label), value);
    }

    await user.click(within(form()).getByRole('button', { name: 'Add holding' }));

    expect(within(form()).getByRole('alert')).toHaveTextContent(message);
    expect(calls.add).not.toHaveBeenCalled();
  });

  it('says when a holding could not be added', async () => {
    const user = await open(fakeClient(DATA, { failAdd: true }).client);
    await user.type(within(form()).getByLabelText('Ticker'), 'jepi');
    await user.type(within(form()).getByLabelText('Shares'), '5');
    await user.type(within(form()).getByLabelText('Current price'), '56.10');

    await user.click(within(form()).getByRole('button', { name: 'Add holding' }));

    expect(await within(form()).findByRole('alert')).toHaveTextContent('Something went wrong');
  });

  it('removes a holding', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.click(screen.getByRole('button', { name: 'Remove CONY' }));

    expect(calls.remove).toHaveBeenCalledWith({ id: 'h-cony' });
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(1));
  });

  it('shows the brokerage cash, and saves a new amount when the box is left', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);
    expect(cash()).toHaveValue('154.45');

    await user.clear(cash());
    await user.type(cash(), '200');
    await user.tab();

    expect(calls.cash).toHaveBeenCalledWith({ cashCents: 20_000 });
    await waitFor(() => expect(cash()).toHaveValue('200.00'));
  });

  it('saves nothing when the cash is left as it was', async () => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.click(cash());
    await user.tab();

    expect(calls.cash).not.toHaveBeenCalled();
  });

  it.each(['lots', '-5', '1.234'])('refuses brokerage cash of %j', async (text) => {
    const { client, calls } = fakeClient();
    const user = await open(client);

    await user.clear(cash());
    await user.type(cash(), text);
    await user.tab();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter the cash as a dollar amount, like 154.45.',
    );
    expect(calls.cash).not.toHaveBeenCalled();
    expect(cash()).toHaveValue('154.45');
  });

  it('never asks for an account number', async () => {
    await open(fakeClient().client);

    expect(screen.getByText(/never enter an account number/i)).toBeVisible();
  });

  it('T21: a view-only member sees the list and cash, and nothing to change', async () => {
    await open(fakeClient().client, 'view');

    expect(within(list()).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText(/Cash/)).toHaveTextContent('$154.45');
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
  });
});
