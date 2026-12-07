import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ForecastData } from '@withinmeans/domain';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { AccountsPage } from './AccountsPage';
import type { BalanceAccount } from './accounts/types';
import { accountsStub } from './accountsStub';
import { noForecast, seededForecast } from './forecastStub';
import { holdingsStub } from './holdingsStub';

function open(
  options: {
    data?: ForecastData;
    role?: Role;
    fail?: boolean;
    accounts?: BalanceAccount[];
  } = {},
) {
  let data = options.data ?? seededForecast;
  const setCushion = vi.fn((input: { cushionCents: number }) => {
    if (options.fail === true) return Promise.reject(new Error('boom'));
    data = { ...data, cushionCents: input.cushionCents };
    return Promise.resolve({});
  });
  render(
    <RoleProvider role={options.role ?? 'owner'}>
      <AccountsPage
        client={{
          ...holdingsStub,
          addAccount: accountsStub.addAccount,
          forecastPage: { query: () => Promise.resolve(data) },
          setCushion: { mutate: setCushion },
          balancesPage: {
            query: () =>
              Promise.resolve({
                today: '2026-11-18',
                accounts: options.accounts ?? [],
                categories: [],
              }),
          },
        }}
      />
    </RoleProvider>,
  );
  return { setCushion, user: userEvent.setup() };
}

const forecast = () => screen.findByRole('region', { name: 'Checking forecast' });

describe('P4-04 the checking forecast on Accounts (spec §5.8, §6.5)', () => {
  it('answers whether checking covers the month, with the lowest point', async () => {
    open();
    const card = await forecast();

    expect(card).toHaveTextContent('Will checking cover the rest of November?');
    expect(card).toHaveTextContent('Yes — checking covers the rest of November');
    expect(card).toHaveTextContent(
      'Lowest $1,072.12 today · $72.12 above your $1,000 cushion. Ends the month at $4,297.12.',
    );
    expect(card).toHaveTextContent('Below your cushion on Tue, Dec 1: −$702.88');
    expect(card).toHaveTextContent('Gas card has no November balance yet');
  });

  it('lists today’s balance and then each deposit and payment', async () => {
    open();
    const rows = within(await forecast()).getAllByRole('row');

    expect(rows).toHaveLength(5);
    expect(rows[1]).toHaveTextContent('Nov 18Balance today$1,140.12');
    expect(rows[2]).toHaveTextContent('Water & sewerRecurring bill · unpaid−$68.00$1,072.12');
    expect(rows[3]).toHaveTextContent('Paycheck · Main jobExpected+$3,225.00$4,297.12');
  });

  it('shows the lowest point of the month on the Checking tile', async () => {
    open();
    await forecast();

    const tiles = within(screen.getByRole('list', { name: 'Totals' }));
    expect(tiles.getByText('Checking').closest('li')).toHaveTextContent(
      'Lowest this month $1,072.12',
    );
  });

  it('names the account on the tile when there is more than one checking account', async () => {
    const checking = (id: string, name: string, isPrimaryChecking: boolean) => ({
      id,
      name,
      type: 'checking' as const,
      isPrimaryChecking,
      balanceCents: 100_000,
      balanceDate: '2026-11-18',
      sinceCents: 0,
    });
    open({
      accounts: [checking('a', 'Everyday checking', true), checking('b', 'Spare', false)],
    });
    await forecast();

    const tiles = within(screen.getByRole('list', { name: 'Totals' }));
    expect(tiles.getByText('Checking').closest('li')).toHaveTextContent(
      'Everyday checking lowest this month $1,072.12',
    );
  });

  it('shifts the next payday by a week when asked', async () => {
    const { user } = open();
    const card = await forecast();

    await user.click(
      within(card).getByRole('checkbox', { name: 'What if the Nov 20 paycheck is a week late?' }),
    );

    expect(card).toHaveTextContent('Nov 27Paycheck · Main jobExpected · a week late');
  });

  it('has no late-paycheck question when no paycheck is coming', async () => {
    open({ data: { ...seededForecast, deposits: [] } });

    expect(within(await forecast()).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('saves a new cushion and works the forecast out again', async () => {
    const { setCushion, user } = open();
    const card = await forecast();
    const input = within(card).getByLabelText('Keep at least');

    await user.clear(input);
    await user.type(input, '1,500{Enter}');

    expect(setCushion).toHaveBeenCalledTimes(1);
    expect(setCushion).toHaveBeenCalledWith({ cushionCents: 150_000 });
    await waitFor(() => expect(card).toHaveTextContent('below your $1,500 cushion'));
  });

  it('does not save a cushion that has not changed', async () => {
    const { setCushion, user } = open();
    const input = within(await forecast()).getByLabelText('Keep at least');

    await user.click(input);
    await user.tab();

    expect(setCushion).not.toHaveBeenCalled();
  });

  it('refuses a cushion that is not an amount, and says why', async () => {
    const { setCushion, user } = open();
    const card = await forecast();
    const input = within(card).getByLabelText('Keep at least');

    await user.clear(input);
    await user.type(input, 'lots{Enter}');

    expect(setCushion).not.toHaveBeenCalled();
    expect(within(card).getByRole('alert')).toHaveTextContent('Enter the cushion');
  });

  it('says so when saving the cushion fails', async () => {
    const { user } = open({ fail: true });
    const card = await forecast();
    const input = within(card).getByLabelText('Keep at least');

    await user.clear(input);
    await user.type(input, '2000{Enter}');

    expect(await within(card).findByRole('alert')).toBeInTheDocument();
  });

  it('shows a view-only member the forecast without the cushion field', async () => {
    open({ role: 'view' });
    const card = await forecast();

    expect(card).toHaveTextContent('Keep at least $1,000 in checking');
    expect(within(card).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('has an empty state until checking has a balance', async () => {
    open({ data: noForecast });

    expect(await forecast()).toHaveTextContent('Add a checking balance to see the forecast.');
  });
});
