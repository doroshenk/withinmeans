/** F-02: moved from `IncomePage.moves.phone.test.tsx`; only the page rendered changed. */
import type { IncomeData, MoneyMoveItem } from '@withinmeans/domain';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { WeeklyAllocationPage } from './WeeklyAllocationPage';
import { novemberIncome } from './incomeFixture';
import { incomeStub } from './incomeStub';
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

const BUCKET_NAMES = [
  'Long-term savings',
  'Checking',
  'Reinvest · weekly payers',
  'Reinvest · monthly payers',
];

const withWeek3 = (...moves: MoneyMoveItem[]): IncomeData => ({
  ...novemberIncome,
  moves: [...novemberIncome.moves, ...moves],
});

const ok = () => vi.fn((_input: unknown) => Promise.resolve({}));

function open(
  options: {
    width?: number;
    role?: Role;
    data?: IncomeData;
    initialMoves?: boolean;
    fail?: boolean;
  } = {},
) {
  setWidth(options.width ?? 390);
  const client = {
    ...incomeStub,
    incomePage: { query: vi.fn(() => Promise.resolve(options.data ?? novemberIncome)) },
    checkOffMove: {
      mutate: vi.fn((_input: unknown) =>
        options.fail === true ? Promise.reject(new Error('boom')) : Promise.resolve({}),
      ),
    },
    uncheckMove: { mutate: ok() },
    applyMoveSuggestion: { mutate: ok() },
  } satisfies IncomeClient;
  render(
    <RoleProvider role={options.role ?? 'owner'}>
      <WeeklyAllocationPage
        client={client}
        {...(options.initialMoves === true ? { initialMoves: true } : {})}
      />
    </RoleProvider>,
  );
  return { client, user: userEvent.setup() };
}

const loaded = () => screen.findByRole('heading', { level: 1, name: 'November 2026' });
const openButton = () => screen.queryByRole('button', { name: /^This week’s money moves/ });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const row = (name: string) => screen.getByRole('listitem', { name });
const done = (name: string) => screen.getByRole('checkbox', { name: `Done: ${name}, week 3` });

/** Opens the Money moves screen from the Weekly allocation page. */
async function movesScreen(options: Parameters<typeof open>[0] = {}) {
  const opened = open(options);
  await loaded();
  await opened.user.click(button(/^This week’s money moves/));
  // Not the page's own table, which has checkboxes of the same names.
  expect(screen.getByRole('heading', { level: 1, name: 'Money moves' })).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  return opened;
}

/** Does the same thing on the desktop table and on the phone screen, and gives what each sent. */
async function onBoth(
  data: IncomeData,
  desktop: (user: ReturnType<typeof userEvent.setup>) => Promise<unknown>,
  phone: (user: ReturnType<typeof userEvent.setup>) => Promise<unknown>,
) {
  const wide = open({ width: 1440, data });
  await loaded();
  await desktop(wide.user);
  cleanup();
  const narrow = await movesScreen({ data });
  await phone(narrow.user);
  const sent = (client: typeof wide.client) => ({
    checked: client.checkOffMove.mutate.mock.calls,
    unchecked: client.uncheckMove.mutate.mock.calls,
    used: client.applyMoveSuggestion.mutate.mock.calls,
  });
  return { desktop: sent(wide.client), phone: sent(narrow.client) };
}

describe('P6-04 phone Money moves', () => {
  it.each(BUCKET_NAMES)(
    'Checking a move on phone records the same MoneyMove as desktop: %s',
    async (name) => {
      const tick = (user: ReturnType<typeof userEvent.setup>) => user.click(done(name));

      const sent = await onBoth(novemberIncome, tick, tick);

      expect(sent.phone).toEqual(sent.desktop);
      expect(sent.phone.checked).toHaveLength(1);
    },
  );

  it('unchecks the same move as desktop', async () => {
    const data = withWeek3({ week: 3, bucket: 'checking', movedCents: 5_093 });
    const tick = (user: ReturnType<typeof userEvent.setup>) => user.click(done('Checking'));

    const sent = await onBoth(data, tick, tick);

    expect(sent.phone).toEqual(sent.desktop);
    expect(sent.phone.unchecked).toHaveLength(1);
  });

  it('"Moved a different amount" records what desktop’s "You moved" box does', async () => {
    const sent = await onBoth(
      novemberIncome,
      async (user) => {
        const box = screen.getByRole('textbox', { name: 'You moved: Checking, week 3' });
        await user.clear(box);
        await user.type(box, '20{Enter}');
      },
      async (user) => {
        await user.click(button('Moved a different amount: Checking'));
        const box = screen.getByRole('textbox', { name: 'Amount moved: Checking' });
        expect(box).toHaveValue('50.93');
        expect(box).toHaveAttribute('inputmode', 'decimal');
        await user.clear(box);
        await user.type(box, '20');
        await user.click(button('Save'));
      },
    );

    expect(sent.phone).toEqual(sent.desktop);
    expect(sent.phone.checked).toHaveLength(1);
  });

  it('"Use" records the same suggestion as desktop', async () => {
    const sent = await onBoth(
      novemberIncome,
      (user) => user.click(button('Use: Reinvest · weekly payers, week 3')),
      (user) => user.click(button('Use: Reinvest · weekly payers, week 3')),
    );

    expect(sent.phone).toEqual(sent.desktop);
    expect(sent.phone.used).toHaveLength(1);
  });

  it('T4: shows what is left to move and the four moves', async () => {
    await movesScreen();

    expect(screen.getByRole('heading', { level: 1, name: 'Money moves' })).toHaveFocus();
    expect(screen.getByText('Week 3 · Nov 15 – 21')).toBeInTheDocument();
    const left = screen.getByRole('region', { name: 'Left to move this week' });
    expect(left).toHaveTextContent('$277.14');
    // F-04: five buckets (was four).
    expect(left).toHaveTextContent('0 of 5 done · $0.00 moved');
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(row('Long-term savings')).toHaveTextContent('$71.76');
    expect(row('Checking')).toHaveTextContent('$50.93');
    expect(row('Reinvest · weekly payers')).toHaveTextContent(
      'Suggested: Buy 1 YMAX = $13.85 · $0.35 stays',
    );
    expect(row('Reinvest · weekly payers')).toHaveTextContent(/includes \$[\d.]+ carried in/);
    expect(row('Reinvest · monthly payers')).toHaveTextContent('$140.25');
  });

  it('shows a move that is done, and what it left behind', async () => {
    await movesScreen({ data: withWeek3({ week: 3, bucket: 'checking', movedCents: 2_000 }) });

    expect(done('Checking')).toBeChecked();
    expect(row('Checking')).toHaveTextContent('$20.00');
    expect(row('Checking')).toHaveTextContent('$30.93 carries over');
    expect(screen.getByRole('region', { name: 'Left to move this week' })).toHaveTextContent(
      '1 of 5 done · $20.00 moved',
    );
    expect(button('Moved a different amount: Checking')).toBeInTheDocument();
  });

  it('asks for an amount it can read, and can be cancelled', async () => {
    const { client, user } = await movesScreen();
    await user.click(button('Moved a different amount: Checking'));
    const box = screen.getByRole('textbox', { name: 'Amount moved: Checking' });
    await user.clear(box);
    await user.type(box, 'lots');
    await user.click(button('Save'));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount, like 25.00.');
    expect(client.checkOffMove.mutate).not.toHaveBeenCalled();

    await user.click(button('Cancel'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the amount typed when the save fails', async () => {
    const { user } = await movesScreen({ fail: true });
    await user.click(button('Moved a different amount: Checking'));
    const box = screen.getByRole('textbox', { name: 'Amount moved: Checking' });
    await user.clear(box);
    await user.type(box, '20');
    await user.click(button('Save'));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(box).toHaveValue('20');
  });

  it('reads the month again after a move', async () => {
    const { client, user } = await movesScreen();
    await user.click(done('Checking'));

    await waitFor(() => expect(client.incomePage.query).toHaveBeenCalledTimes(2));
  });

  it('only shows what is done to a view-only member', async () => {
    await movesScreen({ role: 'view' });

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(row('Checking')).getByText('Not done')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Use|different amount/ })).not.toBeInTheDocument();
  });
});

describe('P6-04 where Money moves opens from', () => {
  it('has a card on the phone Weekly allocation page, and closes back to it', async () => {
    const { user } = open();
    await loaded();
    expect(openButton()).toHaveTextContent('$277.14 left · 0 of 5 done');
    await user.click(button(/^This week’s money moves/));
    await user.click(button('Close'));

    expect(await loaded()).toBeInTheDocument();
    expect(openButton()).toHaveFocus();
  });

  it('opens straight to it when asked to, as Home does', async () => {
    open({ initialMoves: true });

    expect(await screen.findByRole('heading', { name: 'Money moves' })).toBeInTheDocument();
  });

  it('is not offered on desktop', async () => {
    open({ width: 1440 });
    await loaded();

    expect(openButton()).not.toBeInTheDocument();
  });

  it('shows the page instead when there is nothing to move this week', async () => {
    open({ initialMoves: true, data: { ...novemberIncome, status: 'not-started' } });

    expect(await loaded()).toBeInTheDocument();
    expect(openButton()).not.toBeInTheDocument();
  });
});

describe('P6-04 review findings', () => {
  it('says what went wrong on the card it happened on', async () => {
    const { user } = await movesScreen({ fail: true });
    await user.click(done('Reinvest · monthly payers'));

    const alert = await within(row('Reinvest · monthly payers')).findByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('does not jump to Money moves later, when it was asked for with nothing to move', async () => {
    const { client, user } = open({
      initialMoves: true,
      data: { ...novemberIncome, status: 'not-started' },
    });
    await loaded();
    client.incomePage.query.mockResolvedValue(novemberIncome);

    await user.click(button('Previous month'));

    expect(await screen.findByRole('button', { name: /^This week’s money moves/ })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Money moves' })).not.toBeInTheDocument();
  });
});

describe('F-03 carry a move over at $0 on phone', () => {
  it('"Carry over" records the same $0 move as desktop', async () => {
    const carry = (user: ReturnType<typeof userEvent.setup>) =>
      user.click(button('Carry over: Checking, week 3'));

    const sent = await onBoth(novemberIncome, carry, carry);

    expect(sent.phone).toEqual(sent.desktop);
    expect(sent.phone.checked).toEqual([
      [{ ym: '2026-11', week: 3, bucket: 'checking', movedCents: 0 }],
    ]);
  });

  it('"Moved a different amount" records $0 too', async () => {
    const { client, user } = await movesScreen();
    await user.click(button('Moved a different amount: Checking'));
    const box = screen.getByRole('textbox', { name: 'Amount moved: Checking' });

    await user.clear(box);
    await user.type(box, '0.00');
    await user.click(button('Save'));

    expect(client.checkOffMove.mutate).toHaveBeenCalledWith({
      ym: '2026-11',
      week: 3,
      bucket: 'checking',
      movedCents: 0,
    });
  });

  it('is not offered on a move that is done', async () => {
    await movesScreen({ data: withWeek3({ week: 3, bucket: 'checking', movedCents: 0 }) });

    expect(done('Checking')).toBeChecked();
    expect(row('Checking')).toHaveTextContent('$50.93 carries over');
    expect(screen.queryByRole('button', { name: 'Carry over: Checking, week 3' })).toBeNull();
    expect(button('Carry over: Long-term savings, week 3')).toBeInTheDocument();
  });

  it('is not offered to a view-only member', async () => {
    await movesScreen({ role: 'view' });

    expect(screen.queryByRole('button', { name: /^Carry over/ })).toBeNull();
  });
});

describe('F-04 five moves on phone', () => {
  it('lists five moves, and counts them out of five', async () => {
    await movesScreen();

    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(row('Reinvest · quarterly payers')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Left to move this week' })).toHaveTextContent(
      '0 of 5 done',
    );
  });
});
