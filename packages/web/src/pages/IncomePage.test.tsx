import type { IncomeData } from '@withinmeans/domain';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { onAPhone } from '../testPhone';
import { IncomePage } from './IncomePage';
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
      <IncomePage client={client} onNavigate={onNavigate} />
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

describe('P3-09 summary tiles and tabs', () => {
  it('shows the month’s income by type and its total', async () => {
    open();
    await loaded();
    const tiles = screen.getByRole('region', { name: 'This month’s investment income' });

    expect(tiles).toHaveTextContent('$960.00');
    expect(tiles).toHaveTextContent('$278.73');
    expect(tiles).toHaveTextContent('$674.45');
    expect(tiles).toHaveTextContent('$1,913.18');
    expect(tiles).toHaveTextContent('25% checking · 75% reinvest weekly');
  });

  it('starts on the Options tab', async () => {
    open();
    await loaded();

    expect(screen.getByRole('tab', { name: 'Options premiums' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('listitem', { name: 'AMD put, opened Nov 10' })).toHaveTextContent(
      '$430.00',
    );
  });

  it('logs an options premium', async () => {
    const { user, client } = open();
    await loaded();

    await user.click(screen.getByRole('button', { name: '+ Log an options premium' }));
    const form = screen.getByRole('form', { name: 'Log a trade' });
    await user.type(within(form).getByLabelText('Ticker'), 'sofi');
    await user.type(within(form).getByLabelText('Strike'), '24');
    await user.type(within(form).getByLabelText('Expiration'), '2026-11-28');
    await user.type(within(form).getByLabelText('Premium collected'), '184');
    await user.click(within(form).getByRole('button', { name: 'Save trade' }));

    expect(client.logOptionTrade.mutate).toHaveBeenCalledWith({
      ticker: 'SOFI',
      kind: 'put',
      strikeCents: 2_400,
      expiration: '2026-11-28',
      contracts: 1,
      openDate: '2026-11-18',
      premiumCents: 18_400,
    });
  });

  it('buys a trade back from its action panel', async () => {
    const { user, client } = open();
    await loaded();

    await user.click(screen.getByRole('button', { name: 'Update AMD put, opened Nov 10' }));
    await user.click(screen.getByRole('button', { name: 'Bought to close' }));
    await user.type(screen.getByLabelText('Total paid to buy back'), '96');
    expect(screen.getByText(/Net kept \$334\.00/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save close' }));

    expect(client.closeOptionTrade.mutate).toHaveBeenCalledWith({
      id: 'b',
      date: '2026-11-18',
      costCents: 9_600,
    });
  });

  it('says which shares to record after an assignment', async () => {
    const { user, client, onNavigate } = open();
    await loaded();

    await user.click(screen.getByRole('button', { name: 'Update AMD put, opened Nov 10' }));
    await user.click(screen.getByRole('button', { name: 'Assigned' }));
    await user.click(screen.getByRole('button', { name: 'Save assignment' }));

    expect(client.assignOptionTrade.mutate).toHaveBeenCalledWith({ id: 'b', date: '2026-11-18' });
    expect(await screen.findByText(/record the buy/)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Record the shares on Accounts' }));
    expect(onNavigate).toHaveBeenCalledWith('accounts');
  });

  it('deletes a trade only after confirming', async () => {
    const { user, client } = open();
    await loaded();

    await user.click(screen.getByRole('button', { name: 'Delete AMD put, opened Nov 10' }));
    expect(client.removeOptionTrade.mutate).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));

    expect(client.removeOptionTrade.mutate).toHaveBeenCalledWith({ id: 'b' });
  });

  it('saves a daily payer’s Monday to Friday week', async () => {
    const { user, client } = open();
    await loaded();
    await user.click(screen.getByRole('tab', { name: 'Weekly & daily dividends' }));
    const grid = screen.getByRole('form', { name: 'STRC week of Nov 16' });

    expect(within(grid).getByLabelText('STRC Tue, Nov 17')).toHaveValue('12.35');
    await user.type(within(grid).getByLabelText('STRC Wed, Nov 18'), '4.10');
    await user.click(within(grid).getByRole('button', { name: 'Save week' }));

    expect(client.saveDividendWeek.mutate).toHaveBeenCalledWith({
      ticker: 'STRC',
      weekOf: '2026-11-16',
      amounts: [null, 1_235, 410, null, null],
    });
  });

  it('logs a single payment', async () => {
    const { user, client } = open();
    await loaded();
    await user.click(screen.getByRole('tab', { name: 'Monthly dividends' }));
    expect(screen.getByText('2 of 4 paid this month')).toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Log a payment' });

    await user.selectOptions(within(form).getByLabelText('Ticker'), 'EGGY');
    await user.type(within(form).getByLabelText('Amount'), '52.10');
    await user.click(within(form).getByRole('button', { name: 'Save payment' }));

    expect(client.logDividend.mutate).toHaveBeenCalledWith({
      ticker: 'EGGY',
      date: '2026-11-18',
      amountCents: 5_210,
    });
  });

  it('deletes a payment only after confirming', async () => {
    const { user, client } = open();
    await loaded();
    await user.click(screen.getByRole('tab', { name: 'Monthly dividends' }));

    await user.click(screen.getByRole('button', { name: 'Delete CONY payment, Nov 17' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));

    expect(client.removeDividend.mutate).toHaveBeenCalledWith({ id: 'CONY 2026-11-17' });
  });
});

describe('P3-09 empty and view-only', () => {
  it('has an empty state with a next step and a preview', async () => {
    const { user, onNavigate } = open(emptyIncome);
    await loaded();

    expect(screen.getByRole('heading', { name: 'No investment income yet' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'What you’ll see here' })).toHaveTextContent('$0.00');
    await user.click(screen.getByRole('button', { name: 'Add your holdings' }));
    expect(onNavigate).toHaveBeenCalledWith('accounts');
    await user.click(screen.getByRole('button', { name: 'Log an options premium' }));
    expect(screen.getByRole('form', { name: 'Log a trade' })).toBeInTheDocument();
  });

  it('T21: gives a view-only member nothing to change', async () => {
    const { user } = open(novemberIncome, 'view');
    await loaded();

    for (const tab of ['Options premiums', 'Weekly & daily dividends', 'Monthly dividends']) {
      await user.click(screen.getByRole('tab', { name: tab }));
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^(\+ )?(Log|Use|Update|Delete|Save|Add)/ }),
      ).not.toBeInTheDocument();
    }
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

  it('“+ Log income” goes to the new ticker field when no ticker pays that way', async () => {
    const monthlyOnly = novemberIncome.holdings.filter((h) => h.payFrequency === 'monthly');
    const { user } = open({ ...novemberIncome, holdings: monthlyOnly, payments: [] });
    await loaded();
    await user.click(screen.getByRole('tab', { name: 'Weekly & daily dividends' }));

    await user.click(screen.getByRole('button', { name: '+ Log income' }));

    expect(
      within(screen.getByRole('form', { name: 'Add a holding' })).getByLabelText('Ticker'),
    ).toHaveFocus();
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

describe('P3-11 opening on a tab', () => {
  it('shows the tab "View" asked for', async () => {
    render(
      <IncomePage
        client={{ ...incomeStub, incomePage: { query: () => Promise.resolve(novemberIncome) } }}
        initialTab="monthly"
      />,
    );

    expect(await screen.findByRole('tabpanel')).toHaveAccessibleName('Monthly dividends');
  });
});

describe('P6-05 income forms as bottom sheets at 390px', () => {
  onAPhone();
  const sheet = (name: string | RegExp) => screen.getByRole('dialog', { name });
  const tab = (user: ReturnType<typeof userEvent.setup>, name: string) =>
    user.click(screen.getByRole('tab', { name }));

  it('updates an options trade in a sheet', async () => {
    const { user } = open();
    await loaded();
    await user.click(screen.getAllByRole('button', { name: /^Update AMD put/ })[0] as HTMLElement);

    expect(within(sheet(/^Update AMD put/)).getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  it('logs a payment in a sheet, which closes once saved', async () => {
    const { user } = open();
    await loaded();
    await tab(user, 'Monthly dividends');
    expect(screen.queryByRole('form', { name: 'Log a payment' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Log a payment' }));
    await user.type(within(sheet('Log a payment')).getByLabelText('Amount'), '12');
    await user.click(within(sheet('Log a payment')).getByRole('button', { name: 'Save payment' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it.each([
    ['+ Edit STRC’s week', 'STRC’s week'],
    ['+ Add a new ticker', 'Add a new ticker'],
  ])('"%s" opens the "%s" sheet', async (opener, title) => {
    const { user } = open();
    await loaded();
    await tab(user, 'Weekly & daily dividends');
    await user.click(screen.getByRole('button', { name: opener }));

    expect(within(sheet(title)).getAllByRole('textbox').length).toBeGreaterThan(0);
  });
});

describe('P6-05 review findings at 390px', () => {
  onAPhone();

  it('keeps saying a new ticker was saved when the page couldn’t refresh', async () => {
    let loads = 0;
    const { user } = open(novemberIncome, 'owner', {
      incomePage: {
        query: () =>
          ++loads === 1 ? Promise.resolve(novemberIncome) : Promise.reject(new Error('boom')),
      },
    });
    await loaded();
    await user.click(screen.getByRole('tab', { name: 'Weekly & daily dividends' }));
    await user.click(screen.getByRole('button', { name: '+ Add a new ticker' }));
    const form = within(screen.getByRole('dialog', { name: 'Add a new ticker' }));
    await user.type(form.getByLabelText('Ticker'), 'SPYI');
    await user.type(form.getByLabelText(/Shares/), '2');
    await user.type(form.getByLabelText(/price/i), '50');
    await user.click(form.getByRole('button', { name: /^Add/ }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('Saved, but this page couldn’t refresh.');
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
