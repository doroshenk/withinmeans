import type { IncomeData } from '@withinmeans/domain';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

    // F-04: and quarterly.
    for (const tab of [
      'Options premiums',
      'Weekly & daily dividends',
      'Monthly dividends',
      'Quarterly dividends',
    ]) {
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

describe('P3-09 review findings', () => {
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

describe('F-02 the money moves have moved to Weekly allocation', () => {
  it('shows no week cards and no prices panel', async () => {
    open();
    await loaded();

    expect(
      screen.queryByRole('region', { name: /money moves, week by week/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Current prices used for reinvest suggestions' }),
    ).not.toBeInTheDocument();
    // The tabs are still here.
    expect(screen.getByRole('tablist', { name: 'Kind of income' })).toBeInTheDocument();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('has no phone money-moves card', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 767px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    open();
    await loaded();

    expect(
      screen.queryByRole('button', { name: /^This week’s money moves/ }),
    ).not.toBeInTheDocument();
  });
});

describe('F-04 quarterly dividends', () => {
  const withKo: IncomeData = {
    ...novemberIncome,
    holdings: [
      ...novemberIncome.holdings,
      {
        id: 'KO',
        ticker: 'KO',
        payFrequency: 'quarterly',
        sharesMicro: 1_000_000,
        priceCents: 6_000,
        priceUpdatedOn: '2026-11-15',
      },
    ],
    payments: [
      ...novemberIncome.payments,
      {
        id: 'KO 2026-11-16',
        ticker: 'KO',
        date: '2026-11-16',
        amountCents: 4_850,
        incomeType: 'quarterly',
      },
    ],
  };

  it('has a Quarterly dividends tab that logs a quarterly payer’s payment', async () => {
    const { user, client } = open(withKo);
    await loaded();

    await user.click(screen.getByRole('tab', { name: 'Quarterly dividends' }));
    const panel = screen.getByRole('tabpanel', { name: 'Quarterly dividends' });
    expect(panel).toHaveTextContent('Quarterly dividends total');
    expect(panel).toHaveTextContent('$48.50');
    const form = within(panel).getByRole('form', { name: 'Log a payment' });
    expect(within(form).getByLabelText('Ticker')).toHaveDisplayValue('KO');
    await user.type(within(form).getByLabelText('Amount'), '12.00');
    await user.click(within(form).getByRole('button', { name: 'Save payment' }));

    expect(client.logDividend.mutate).toHaveBeenCalledWith({
      ticker: 'KO',
      date: '2026-11-18',
      amountCents: 1_200,
    });
  });

  it('monthly payers are not offered on the quarterly tab', async () => {
    const { user } = open(withKo);
    await loaded();

    await user.click(screen.getByRole('tab', { name: 'Quarterly dividends' }));
    const form = screen.getByRole('form', { name: 'Log a payment' });
    expect(within(form).queryByRole('option', { name: 'CONY' })).not.toBeInTheDocument();
  });
});
