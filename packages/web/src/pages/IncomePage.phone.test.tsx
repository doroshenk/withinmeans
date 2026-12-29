import type { IncomeData } from '@withinmeans/domain';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { IncomePage } from './IncomePage';
import { novemberIncome } from './incomeFixture';
import { emptyIncome, incomeStub } from './incomeStub';
import type { IncomeClient } from './investing/types';

/** jsdom has no layout: fake matchMedia so the max-width query answers for this width. */
function setWidth(px: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return {
      matches: max ? px <= Number(max[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
}
afterEach(() => vi.unstubAllGlobals());

/** The November seed with STRC paid on Monday and Tuesday of this week. */
const data: IncomeData = {
  ...novemberIncome,
  payments: [
    ...novemberIncome.payments.filter((p) => p.ticker !== 'STRC'),
    { id: 's1', ticker: 'STRC', date: '2026-11-16', amountCents: 410, incomeType: 'weekly' },
    { id: 's2', ticker: 'STRC', date: '2026-11-17', amountCents: 416, incomeType: 'weekly' },
  ],
};

const ok = () => vi.fn(() => Promise.resolve({}));

function open(options: { width?: number; role?: Role; data?: IncomeData; fail?: boolean } = {}) {
  setWidth(options.width ?? 390);
  const save = () =>
    vi.fn(() => (options.fail === true ? Promise.reject(new Error('boom')) : Promise.resolve({})));
  const client = {
    ...incomeStub,
    incomePage: { query: vi.fn(() => Promise.resolve(options.data ?? data)) },
    logOptionTrade: { mutate: save() },
    logDividend: { mutate: save() },
    saveDividendWeek: { mutate: ok() },
  } satisfies IncomeClient;
  const onNavigate = vi.fn();
  render(
    <RoleProvider role={options.role ?? 'owner'}>
      <IncomePage client={client} onNavigate={onNavigate} />
    </RoleProvider>,
  );
  return { client, onNavigate, user: userEvent.setup() };
}

const loaded = () => screen.findByRole('heading', { level: 1, name: 'November 2026' });

/** Opens the Log income screen on a tab. */
async function logScreen(
  tab: 'Options' | 'Weekly/daily' | 'Monthly' = 'Weekly/daily',
  options: Parameters<typeof open>[0] = {},
) {
  const opened = open(options);
  await loaded();
  await opened.user.click(screen.getByRole('button', { name: '+ Log income' }));
  await opened.user.click(screen.getByRole('tab', { name: tab }));
  return opened;
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const box = (name: string) => screen.getByRole('textbox', { name });
const preview = () => screen.getByRole('region', { name: /^How it splits/ });

describe('P6-03 phone Log income', () => {
  it('opens a screen with the four type tabs, and closes back to the page', async () => {
    const { user } = await logScreen();

    expect(screen.getByRole('heading', { level: 1, name: 'Log income' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Options',
      'Weekly/daily',
      'Monthly',
      'Quarterly', // F-04
    ]);

    await user.click(button('Close'));
    expect(await loaded()).toBeInTheDocument();
  });

  it('shows ticker chips and a daily payer’s week, on today', async () => {
    const { user } = await logScreen();
    await user.click(button('STRC'));

    expect(button('STRC')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('group', { name: 'STRC · week of Nov 16' })).toHaveTextContent(
      '$8.26 so far',
    );
    expect(button('Mon 16 $4.10')).toBeEnabled();
    expect(button('Wed 18 Add')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Thu 19 —')).toBeDisabled();
    expect(box('STRC paid on Wed, Nov 18')).toHaveAttribute('inputmode', 'decimal');
  });

  it('"Same as Tue" copies Tuesday’s amount into the chosen day', async () => {
    const { client, user } = await logScreen();
    await user.click(button('STRC'));

    await user.click(button('Same as Tue · $4.16'));
    expect(box('STRC paid on Wed, Nov 18')).toHaveValue('4.16');

    await user.click(button('Save'));
    expect(client.logDividend.mutate).toHaveBeenCalledWith({
      ticker: 'STRC',
      date: '2026-11-18',
      amountCents: 416,
    });
    expect(client.saveDividendWeek.mutate).not.toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('Logged $4.16 from STRC.');
  });

  it('replaces the amount of a day that already has one', async () => {
    const { client, user } = await logScreen();
    await user.click(button('STRC'));

    await user.click(button('Mon 16 $4.10'));
    expect(box('STRC paid on Mon, Nov 16')).toHaveValue('4.10');
    await user.clear(box('STRC paid on Mon, Nov 16'));
    await user.type(box('STRC paid on Mon, Nov 16'), '4.20');
    await user.click(button('Save'));

    expect(client.saveDividendWeek.mutate).toHaveBeenCalledWith({
      ticker: 'STRC',
      weekOf: '2026-11-16',
      amounts: [420, 416, null, null, null],
    });
    expect(client.logDividend.mutate).not.toHaveBeenCalled();
  });

  it('goes back a week, and no further forward than this one', async () => {
    const { user } = await logScreen();
    await user.click(button('STRC'));
    expect(button('Next week')).toBeDisabled();

    await user.click(button('Previous week'));

    expect(screen.getByRole('group', { name: 'STRC · week of Nov 9' })).toBeInTheDocument();
    expect(box('STRC paid on Fri, Nov 13')).toHaveValue('');
  });

  it('previews the split as the amount is typed', async () => {
    const { user } = await logScreen();
    await user.click(button('STRC'));
    expect(preview()).toHaveTextContent('How it splits · Weekly & daily split');
    expect(preview()).toHaveTextContent('Checking 25%$0.00');

    await user.type(box('STRC paid on Wed, Nov 18'), '4.16');

    expect(preview()).toHaveTextContent('Checking 25%$1.04');
    expect(preview()).toHaveTextContent('Reinvest · weekly 75%$3.12');
  });

  it('logs a payer without a grid on a date', async () => {
    const { client, user } = await logScreen('Monthly');
    await user.click(button('JEPQ'));
    expect(screen.queryByRole('button', { name: /^Mon / })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Paid on')).toHaveValue('2026-11-18');

    await user.type(box('JEPQ amount paid'), '12.00');
    await user.click(button('Save'));

    expect(client.logDividend.mutate).toHaveBeenCalledWith({
      ticker: 'JEPQ',
      date: '2026-11-18',
      amountCents: 1_200,
    });
    await waitFor(() => expect(box('JEPQ amount paid')).toHaveValue(''));
  });

  it('says what is missing instead of saving', async () => {
    const { client, user } = await logScreen('Monthly');
    await user.click(button('Save'));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter the amount paid.');
    expect(client.logDividend.mutate).not.toHaveBeenCalled();
  });

  it('keeps what was typed when the save fails', async () => {
    const { user } = await logScreen('Monthly', { fail: true });
    await user.type(box('BTCI amount paid'), '12');
    await user.click(button('Save'));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(box('BTCI amount paid')).toHaveValue('12');
  });

  it('with no ticker that pays this way, points to Accounts', async () => {
    const { onNavigate, user } = await logScreen('Monthly', {
      data: { ...data, holdings: data.holdings.filter((h) => h.payFrequency !== 'monthly') },
    });

    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    await user.click(button('Add a ticker on Accounts'));
    expect(onNavigate).toHaveBeenCalledWith('accounts');
  });
});

describe('P6-03 phone options premium', () => {
  it('leads from the premium to strike and expiration', async () => {
    const { client, user } = await logScreen('Options');
    await user.click(button('AMD'));
    await user.type(box('AMD premium collected'), '210');
    expect(preview()).toHaveTextContent('How it splits · Options split');
    expect(preview()).toHaveTextContent('Savings 40%$84.00');

    await user.click(button('Next: strike and expiration'));
    await user.type(box('Strike'), '215');
    await user.type(screen.getByLabelText('Expiration'), '2026-12-04');
    await user.click(button('Save trade'));

    expect(client.logOptionTrade.mutate).toHaveBeenCalledWith({
      ticker: 'AMD',
      kind: 'put',
      strikeCents: 21_500,
      expiration: '2026-12-04',
      contracts: 1,
      openDate: '2026-11-18',
      premiumCents: 21_000,
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Logged $210.00 from AMD.');
    expect(box('AMD premium collected')).toHaveValue('');
  });

  it('asks for the premium before moving on, and keeps it when going back', async () => {
    const { user } = await logScreen('Options');
    await user.click(button('Next: strike and expiration'));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the premium you collected.');

    await user.type(box('AMD premium collected'), '210');
    await user.click(button('Next: strike and expiration'));
    await user.click(button('Back'));

    expect(box('AMD premium collected')).toHaveValue('210');
  });

  it('takes a ticker not traded before', async () => {
    const { user } = await logScreen('Options', { data: { ...data, trades: [] } });
    await user.type(box('Ticker'), 'nvda');

    expect(box('NVDA premium collected')).toBeInTheDocument();
  });

  it('says why strike and expiration are not enough yet', async () => {
    const { client, user } = await logScreen('Options');
    await user.type(box('AMD premium collected'), '210');
    await user.click(button('Next: strike and expiration'));
    await user.click(button('Save trade'));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter the strike price.');
    expect(client.logOptionTrade.mutate).not.toHaveBeenCalled();
  });
});

describe('P6-03 where the screen opens from', () => {
  it('opens from the empty page, on options', async () => {
    const { user } = open({ data: emptyIncome });
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Log an options premium' }));

    expect(screen.getByRole('tab', { name: 'Options' })).toHaveAttribute('aria-selected', 'true');
  });

  it('opens from the options tab’s button', async () => {
    const { user } = open();
    await loaded();
    await user.click(button('+ Log an options premium'));

    expect(screen.getByRole('heading', { level: 1, name: 'Log income' })).toBeInTheDocument();
  });

  it('is not used on desktop', async () => {
    const { user } = open({ width: 1440 });
    await loaded();
    await user.click(button('+ Log income'));

    expect(screen.queryByRole('heading', { name: 'Log income' })).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Log a trade' })).toBeInTheDocument();
  });

  it('is not offered to a view-only member', async () => {
    open({ role: 'view' });
    await loaded();

    expect(within(document.body).queryByRole('button', { name: /Log/ })).not.toBeInTheDocument();
  });
});

describe('P6-03 review findings', () => {
  const monday = (c: Awaited<ReturnType<typeof logScreen>>) => c.user.click(button('Mon 16 $4.10'));

  it('keeps a payment someone else logged since the screen loaded', async () => {
    const opened = await logScreen();
    await opened.user.click(button('STRC'));
    await monday(opened);
    opened.client.incomePage.query.mockResolvedValue({
      ...data,
      payments: [
        ...data.payments,
        { id: 's3', ticker: 'STRC', date: '2026-11-18', amountCents: 500, incomeType: 'weekly' },
      ],
    });
    await opened.user.clear(box('STRC paid on Mon, Nov 16'));
    await opened.user.type(box('STRC paid on Mon, Nov 16'), '4.20');
    await opened.user.click(button('Save'));

    expect(opened.client.saveDividendWeek.mutate).toHaveBeenCalledWith({
      ticker: 'STRC',
      weekOf: '2026-11-16',
      amounts: [420, 416, 500, null, null],
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved STRC’s Mon, Nov 16.');
  });

  it('saves nothing when a day’s amount is unchanged', async () => {
    const opened = await logScreen();
    await opened.user.click(button('STRC'));
    await monday(opened);
    await opened.user.click(button('Save'));

    expect(screen.getByRole('alert')).toHaveTextContent('That day already shows $4.10.');
    expect(opened.client.saveDividendWeek.mutate).not.toHaveBeenCalled();
  });

  it.each([
    ['Weekly/daily', 'STRC paid on Wed, Nov 18'],
    ['Monthly', 'BTCI amount paid'],
  ] as const)('keeps what is typed while %s is still saving', async (tab, name) => {
    const { client, user } = await logScreen(tab);
    if (tab === 'Weekly/daily') await user.click(button('STRC'));
    let finish = (_: object) => {};
    client.logDividend.mutate.mockReturnValue(new Promise<object>((r) => (finish = r)));
    await user.type(box(name), '4');
    await user.click(button('Save'));

    await user.type(box(name), '2');
    finish({});

    await screen.findByRole('status');
    expect(box(name)).toHaveValue('42');
  });

  it('stays open when the phone is turned on its side', async () => {
    let resize = () => {};
    let width = 390;
    const user = userEvent.setup();
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return width <= 767;
      },
      addEventListener: (_: string, listener: () => void) => (resize = listener),
      removeEventListener: () => {},
    }));
    render(
      <RoleProvider role="owner">
        <IncomePage
          client={{ ...incomeStub, incomePage: { query: () => Promise.resolve(data) } }}
        />
      </RoleProvider>,
    );
    await loaded();
    await user.click(button('+ Log income'));

    width = 844;
    act(() => resize());

    expect(screen.getByRole('heading', { level: 1, name: 'Log income' })).toBeInTheDocument();
  });

  it('keeps focus on the screen between the two options steps', async () => {
    const { user } = await logScreen('Options');
    await user.type(box('AMD premium collected'), '210');
    await user.click(button('Next: strike and expiration'));
    expect(screen.getByText('AMD · $210.00 · opened Wed, Nov 18')).toHaveFocus();

    await user.click(button('Back'));
    expect(box('AMD premium collected')).toHaveFocus();
  });

  it('keeps focus on the page when closed from the empty state', async () => {
    const { user } = open({ data: emptyIncome });
    await loaded();
    await user.click(button('Log an options premium'));
    await user.click(button('Close'));

    expect(screen.getByRole('main')).toHaveFocus();
  });
});
