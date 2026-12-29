/**
 * F-02: the weekly money moves and the prices panel, moved here from Investment income
 * (`IncomePage.test.tsx`) with their assertions unchanged; only the page rendered is different.
 */
import type { IncomeData } from '@withinmeans/domain';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { WeeklyAllocationPage } from './WeeklyAllocationPage';
import { novemberIncome } from './incomeFixture';
import { emptyIncome, incomeStub } from './incomeStub';
import type { IncomeClient } from './investing/types';

const ok = () => vi.fn(() => Promise.resolve({}));

function open(data: IncomeData = novemberIncome, role: Role = 'owner', overrides = {}) {
  const client = {
    ...incomeStub,
    incomePage: { query: vi.fn(() => Promise.resolve(data)) },
    logOptionTrade: { mutate: ok() },
    closeOptionTrade: { mutate: ok() },
    assignOptionTrade: {
      mutate: vi.fn(() =>
        Promise.resolve({ prompt: { text: 'AMD put assigned Nov 18: record the buy.' } }),
      ),
    },
    removeOptionTrade: { mutate: ok() },
    logDividend: { mutate: ok() },
    saveDividendWeek: { mutate: ok() },
    removeDividend: { mutate: ok() },
    updateHolding: { mutate: ok() },
    checkOffMove: { mutate: ok() },
    applyMoveSuggestion: { mutate: ok() },
    uncheckMove: { mutate: ok() },
    ...overrides,
  } satisfies IncomeClient;
  const onNavigate = vi.fn();
  render(
    <RoleProvider role={role}>
      <WeeklyAllocationPage client={client} onNavigate={onNavigate} />
    </RoleProvider>,
  );
  return { client, onNavigate, user: userEvent.setup() };
}

const loaded = () => screen.findByRole('heading', { level: 1, name: 'November 2026' });
const weekCard = (n: number) => screen.getByRole('region', { name: `Week ${n}` });
const weekHead = (n: number) =>
  within(weekCard(n)).getByRole('button', { name: new RegExp(`^Week ${n}`) });

describe('P3-09 money moves week cards', () => {
  it('Current week’s card starts open', async () => {
    open();
    await loaded();

    expect([1, 2, 3, 4].map((n) => weekHead(n).getAttribute('aria-expanded'))).toEqual([
      'false',
      'false',
      'true',
      'false',
    ]);
    expect(within(weekCard(3)).getByText('This week')).toBeInTheDocument();
  });

  it('T4: week 3 shows what is available in each bucket, with suggestions', async () => {
    open();
    await loaded();
    const row = (name: string) =>
      within(weekCard(3)).getByRole('row', { name: new RegExp(`^${name}`) });

    expect(row('Long-term savings')).toHaveTextContent('$71.76');
    expect(row('Checking')).toHaveTextContent('$50.93');
    expect(row('Reinvest · weekly payers')).toHaveTextContent('Buy 1 YMAX = $13.85 · $0.35 stays');
    expect(row('Reinvest · monthly payers')).toHaveTextContent('$140.25');
    expect(row('Week total')).toHaveTextContent('$277.14');
  });

  it('shows what carried in and what carries into next month', async () => {
    open();
    await loaded();

    expect(screen.getByRole('region', { name: 'Carried in from October' })).toHaveTextContent(
      '$72.35',
    );
    expect(screen.getByRole('region', { name: 'Carries into December' })).toHaveTextContent(
      '$277.14',
    );
    expect(screen.getByText('2 of 4 weeks done')).toBeInTheDocument();
  });

  it('opens and closes a week', async () => {
    const { user } = open();
    await loaded();

    await user.click(weekHead(1));

    expect(weekHead(1)).toHaveAttribute('aria-expanded', 'true');
    expect(within(weekCard(1)).getByRole('table')).toBeInTheDocument();
  });

  it('checks off a move for everything available, then reloads', async () => {
    const { user, client } = open();
    await loaded();

    await user.click(screen.getByRole('checkbox', { name: 'Done: Long-term savings, week 3' }));

    expect(client.checkOffMove.mutate).toHaveBeenCalledWith({
      ym: '2026-11',
      week: 3,
      bucket: 'savings',
    });
    expect(client.incomePage.query).toHaveBeenCalledTimes(2);
  });

  it('moves a different amount when one is typed', async () => {
    const { user, client } = open();
    await loaded();
    const box = screen.getByRole('textbox', { name: 'You moved: Checking, week 3' });

    await user.clear(box);
    await user.type(box, '20{Enter}');

    expect(client.checkOffMove.mutate).toHaveBeenCalledWith({
      ym: '2026-11',
      week: 3,
      bucket: 'checking',
      movedCents: 2_000,
    });
  });

  it('refuses an amount that is not one', async () => {
    const { user, client } = open();
    await loaded();
    const box = screen.getByRole('textbox', { name: 'You moved: Checking, week 3' });

    await user.clear(box);
    await user.type(box, 'lots{Enter}');

    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount');
    expect(client.checkOffMove.mutate).not.toHaveBeenCalled();
  });

  it('unchecks a move', async () => {
    const { user, client } = open();
    await loaded();
    await user.click(weekHead(1));

    await user.click(screen.getByRole('checkbox', { name: 'Done: Checking, week 1' }));

    expect(client.uncheckMove.mutate).toHaveBeenCalledWith({
      ym: '2026-11',
      week: 1,
      bucket: 'checking',
    });
  });

  it('“Use” records a suggestion', async () => {
    const { user, client } = open();
    await loaded();

    await user.click(screen.getByRole('button', { name: 'Use: Reinvest · weekly payers, week 3' }));

    expect(client.applyMoveSuggestion.mutate).toHaveBeenCalledWith({
      ym: '2026-11',
      week: 3,
      bucket: 'reinvest_weekly',
    });
  });

  it('shows the server’s refusal', async () => {
    const { user } = open(novemberIncome, 'owner', {
      checkOffMove: { mutate: () => Promise.reject(new Error('boom')) },
    });
    await loaded();

    await user.click(screen.getByRole('checkbox', { name: 'Done: Checking, week 3' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('cannot check off moves in a month that is not started', async () => {
    open({ ...novemberIncome, status: 'not-started', moves: [] });
    await loaded();

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText(/Start November to check off moves/)).toBeInTheDocument();
  });

  it('asks for splits before it can show moves', async () => {
    const { user, onNavigate } = open({ ...novemberIncome, settings: [], moves: [] });
    await loaded();

    expect(screen.queryByRole('region', { name: 'Week 1' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Set your splits' }));
    expect(onNavigate).toHaveBeenCalledWith('allocation');
  });

  it('loads another month', async () => {
    const { user, client } = open();
    await loaded();

    await user.click(screen.getByRole('button', { name: 'Previous month' }));

    expect(client.incomePage.query).toHaveBeenLastCalledWith({ ym: '2026-10' });
  });
});

describe('P3-09 prices panel', () => {
  const panel = () =>
    screen.getByRole('region', { name: 'Current prices used for reinvest suggestions' });

  it('shows each price with how long ago it was updated', async () => {
    open();
    await loaded();

    expect(within(panel()).getByRole('textbox', { name: 'YMAX price' })).toHaveValue('13.85');
    expect(within(panel()).getAllByText('Updated 3 days ago')).toHaveLength(8);
  });

  it('saves a new price', async () => {
    const { user, client } = open();
    await loaded();
    const box = within(panel()).getByRole('textbox', { name: 'YMAX price' });

    await user.clear(box);
    await user.type(box, '14.10');
    await user.tab();

    expect(client.updateHolding.mutate).toHaveBeenCalledWith({ id: 'YMAX', priceCents: 1_410 });
  });
});

/** A save that stays unfinished until it is released. */
function held() {
  let release = () => {};
  const mutate = vi.fn(
    () =>
      new Promise<object>((resolve) => {
        release = () => resolve({});
      }),
  );
  return { mutate, release: () => release() };
}

describe('P3-09 review findings', () => {
  it('saves a price typed while the one before is still saving', async () => {
    const slow = held();
    const { user } = open(novemberIncome, 'owner', { updateHolding: { mutate: slow.mutate } });
    await loaded();
    const type = async (name: string, price: string) => {
      const box = screen.getByRole('textbox', { name });
      await user.clear(box);
      await user.type(box, price);
      await user.tab();
    };

    await type('YMAX price', '14.10');
    await type('QDTE price', '32.00');
    slow.release();

    await waitFor(() => expect(slow.mutate).toHaveBeenCalledTimes(2));
    expect(slow.mutate).toHaveBeenLastCalledWith({ id: 'QDTE', priceCents: 3_200 });
  });

  it('saves an amount typed while the one before is still saving', async () => {
    const slow = held();
    const { user } = open(novemberIncome, 'owner', { checkOffMove: { mutate: slow.mutate } });
    await loaded();
    const type = async (bucket: string, amount: string) => {
      const box = screen.getByRole('textbox', { name: `You moved: ${bucket}, week 3` });
      await user.clear(box);
      await user.type(box, `${amount}{Enter}`);
    };

    await type('Long-term savings', '10');
    await type('Checking', '20');
    slow.release();

    await waitFor(() => expect(slow.mutate).toHaveBeenCalledTimes(2));
    expect(slow.mutate).toHaveBeenLastCalledWith({
      ym: '2026-11',
      week: 3,
      bucket: 'checking',
      movedCents: 2_000,
    });
  });

  it('puts the saved amount back when one is refused, and says why in that week', async () => {
    const { user } = open(novemberIncome, 'owner', {
      checkOffMove: { mutate: () => Promise.reject(new Error('boom')) },
    });
    await loaded();
    const box = screen.getByRole('textbox', { name: 'You moved: Checking, week 3' });

    await user.clear(box);
    await user.type(box, '999{Enter}');

    expect(await within(weekCard(3)).findByRole('alert')).toBeInTheDocument();
    expect(box).toHaveValue('0.00');
  });

  it('does not ask a view-only member to set anything up', async () => {
    open({ ...novemberIncome, status: 'not-started', settings: [], moves: [] }, 'view');
    await loaded();

    expect(screen.queryByRole('link', { name: 'Set your splits' })).not.toBeInTheDocument();
  });

  it('does not tell a view-only member to start the month', async () => {
    open({ ...novemberIncome, status: 'not-started', moves: [], holdings: [] }, 'view');
    await loaded();

    expect(screen.queryByText(/Start November/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Add holdings/ })).not.toBeInTheDocument();
  });
});

describe('P6-06 a week with nothing to move', () => {
  it('says so, as good news', async () => {
    open({ ...novemberIncome, trades: [], payments: [], moves: [], carryIn: emptyIncome.carryIn });
    await loaded();

    expect(within(weekCard(3)).getByText('Nothing to move this week')).toBeInTheDocument();
  });
});

describe('P6-06 review findings: missing prices', () => {
  it('marks "Add prices to get suggestions" as something still needed', async () => {
    open({ ...novemberIncome, holdings: [] });
    await loaded();

    expect(within(weekCard(3)).getAllByText('Add prices to get suggestions')[0]).toHaveClass(
      'needs-info',
    );
  });
});

describe('F-02 Weekly allocation, its own screen', () => {
  it('is titled Weekly allocation, with the month, its moves and the prices', async () => {
    open();
    await loaded();

    expect(screen.getByText('Weekly allocation', { selector: '.page-kicker' })).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'November money moves, week by week' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Current prices used for reinvest suggestions' }),
    ).toBeInTheDocument();
  });

  it('gives a view-only member nothing to change (T21)', async () => {
    open(novemberIncome, 'view');
    await loaded();

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Use/ })).not.toBeInTheDocument();
  });

  it('has no investment-income tabs or "+ Log income"', async () => {
    open();
    await loaded();

    expect(screen.queryByRole('tablist', { name: 'Kind of income' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Log income' })).not.toBeInTheDocument();
  });

  it('opens on the month a link asks for', async () => {
    const query = vi.fn(() => Promise.resolve({ ...novemberIncome, ym: '2026-10' }));
    render(
      <RoleProvider role="owner">
        <WeeklyAllocationPage
          client={{ ...incomeStub, incomePage: { query } }}
          initialYm="2026-10"
        />
      </RoleProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'October 2026' }),
    ).toBeInTheDocument();
    expect(query).toHaveBeenCalledWith({ ym: '2026-10' });
  });
});

describe('F-03 carry a move over at $0', () => {
  const carryOver = (name: string) => screen.queryByRole('button', { name: `Carry over: ${name}` });

  it('"Carry over" checks the move off at $0, then reloads', async () => {
    const { user, client } = open();
    await loaded();

    await user.click(screen.getByRole('button', { name: 'Carry over: Long-term savings, week 3' }));

    expect(client.checkOffMove.mutate).toHaveBeenCalledWith({
      ym: '2026-11',
      week: 3,
      bucket: 'savings',
      movedCents: 0,
    });
    expect(client.incomePage.query).toHaveBeenCalledTimes(2);
  });

  it('records $0 when 0.00 is typed in "You moved" on a move not done', async () => {
    const { user, client } = open();
    await loaded();
    const box = screen.getByRole('textbox', { name: 'You moved: Checking, week 3' });

    await user.clear(box);
    await user.type(box, '0.00{Enter}');

    expect(client.checkOffMove.mutate).toHaveBeenCalledWith({
      ym: '2026-11',
      week: 3,
      bucket: 'checking',
      movedCents: 0,
    });
  });

  it('records nothing when "You moved" is only passed through', async () => {
    const { user, client } = open();
    await loaded();

    await user.click(screen.getByRole('textbox', { name: 'You moved: Checking, week 3' }));
    await user.tab();

    expect(client.checkOffMove.mutate).not.toHaveBeenCalled();
  });

  it('shows a move done at $0 as done, with everything carrying over', async () => {
    open({
      ...novemberIncome,
      moves: [...novemberIncome.moves, { week: 3, bucket: 'savings', movedCents: 0 }],
    });
    await loaded();
    const row = within(weekCard(3)).getByRole('row', { name: /^Long-term savings/ });

    expect(screen.getByRole('checkbox', { name: 'Done: Long-term savings, week 3' })).toBeChecked();
    // Available, and all of it carries over.
    expect(within(row).getAllByRole('cell', { name: '$71.76' })).toHaveLength(2);
    expect(row).toHaveTextContent('Moved');
    expect(
      screen.getByRole('textbox', { name: 'You moved: Long-term savings, week 3' }),
    ).toHaveValue('0.00');
    expect(carryOver('Long-term savings, week 3')).not.toBeInTheDocument();
  });

  it('carries a $0 move into the next week', async () => {
    const { user } = open({
      ...novemberIncome,
      moves: [...novemberIncome.moves, { week: 3, bucket: 'savings', movedCents: 0 }],
    });
    await loaded();
    await user.click(weekHead(4));
    const next = within(weekCard(4)).getByRole('row', { name: /^Long-term savings/ });

    expect(within(next).getAllByRole('cell')[0]).toHaveTextContent('$71.76');
  });

  it('is offered only on a move not done, with money to move', async () => {
    const { user } = open();
    await loaded();
    await user.click(weekHead(1));

    expect(carryOver('Checking, week 3')).toBeInTheDocument();
    expect(carryOver('Checking, week 1')).not.toBeInTheDocument();
  });

  it('is not offered in a week with nothing to move', async () => {
    open({ ...novemberIncome, trades: [], payments: [], moves: [], carryIn: emptyIncome.carryIn });
    await loaded();

    expect(screen.queryByRole('button', { name: /^Carry over/ })).not.toBeInTheDocument();
  });

  it.each([
    ['a view-only member', novemberIncome, 'view'],
    ['a closed month', { ...novemberIncome, status: 'closed' }, 'owner'],
    ['a month not started', { ...novemberIncome, status: 'not-started', moves: [] }, 'owner'],
  ] as const)('is not offered to %s', async (_what, data, role) => {
    open(data as IncomeData, role);
    await loaded();

    expect(screen.queryByRole('button', { name: /^Carry over/ })).not.toBeInTheDocument();
  });
});

describe('F-04 the reinvest quarterly row', () => {
  const withQuarterly: IncomeData = {
    ...novemberIncome,
    payments: [
      ...novemberIncome.payments,
      { id: 'KO', ticker: 'KO', date: '2026-11-17', amountCents: 5_000, incomeType: 'quarterly' },
    ],
    holdings: [
      ...novemberIncome.holdings,
      {
        id: 'KO',
        ticker: 'KO',
        payFrequency: 'quarterly',
        sharesMicro: 1_000_000,
        priceCents: 2_500,
        priceUpdatedOn: '2026-11-15',
      },
    ],
  };

  it('each week has a fifth row, with a suggestion from quarterly payers', async () => {
    const { user, client } = open(withQuarterly);
    await loaded();
    const row = within(weekCard(3)).getByRole('row', { name: /^Reinvest · quarterly payers/ });

    expect(row).toHaveTextContent('$50.00');
    expect(row).toHaveTextContent(/Buy 2 KO/);
    expect(
      screen.getByRole('button', { name: 'Carry over: Reinvest · quarterly payers, week 3' }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Use: Reinvest · quarterly payers, week 3' }),
    );
    expect(client.applyMoveSuggestion.mutate).toHaveBeenCalledWith({
      ym: '2026-11',
      week: 3,
      bucket: 'reinvest_quarterly',
    });
  });

  it('the week total includes it', async () => {
    open(withQuarterly);
    await loaded();

    expect(within(weekCard(3)).getByRole('row', { name: /^Week total/ })).toHaveTextContent(
      '$327.14',
    );
  });
});
