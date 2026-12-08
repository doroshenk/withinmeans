import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { PaychecksPage } from './PaychecksPage';
import type { PageRow, PaychecksPageClient } from './paychecks/types';
import { paychecksPageStub } from './paychecksPageStub';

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

const row = (id: string, expectedDate: string, receivedCents: number | null): PageRow => ({
  id,
  scheduleId: 's-main',
  scheduleName: 'Main job',
  accountName: 'Everyday checking',
  expectedDate,
  expectedCents: 322_500,
  receivedDate: receivedCents === null ? null : expectedDate,
  receivedCents,
});

/** November on Wed the 18th: one paycheck in, one still to come, $358.05 moved to checking. */
function open(options: { width?: number; role?: Role; fail?: boolean } = {}) {
  setWidth(options.width ?? 390);
  let paychecks = [row('p1', '2026-11-06', 327_218), row('p2', '2026-11-20', null)];
  const calls = { mark: vi.fn(), unmark: vi.fn() };
  const done = () =>
    options.fail === true ? Promise.reject(new Error('boom')) : Promise.resolve({});
  const set = (id: string, receivedCents: number | null, receivedDate: string | null) => {
    paychecks = paychecks.map((p) => (p.id === id ? { ...p, receivedCents, receivedDate } : p));
  };
  const client: PaychecksPageClient = {
    ...paychecksPageStub,
    paychecksPage: {
      query: () =>
        Promise.resolve({
          today: '2026-11-18',
          ym: '2026-11',
          status: 'open',
          checkingMovedCents: 35_805,
          paychecks,
          schedules: [
            {
              id: 's-main',
              name: 'Main job',
              frequency: 'biweekly',
              anchorDate: '2026-11-06',
              semimonthlyDays: null,
              usualCents: 322_500,
              accountId: 'a-checking',
              accountName: 'Everyday checking',
              endedOn: null,
              averageCents: 327_218,
              lastReceivedCents: 327_218,
            },
          ],
          accounts: [],
        }),
    },
    markPaycheckReceived: {
      mutate: async (input) => {
        calls.mark(input);
        await done();
        set(input.id, input.receivedCents, input.receivedDate);
        return {};
      },
    },
    unmarkPaycheckReceived: {
      mutate: async (input) => {
        calls.unmark(input);
        await done();
        set(input.id, null, null);
        return {};
      },
    },
    otherIncome: {
      query: () =>
        Promise.resolve({
          today: '2026-11-18',
          ym: '2026-11',
          entries: [
            {
              id: 'i1',
              date: '2026-11-03',
              source: 'Freelance',
              type: 'other',
              amountCents: 53_420,
              accountId: null,
              accountName: null,
              note: null,
            },
          ],
          recent: [],
          accounts: [],
        }),
    },
    addOtherIncome: { mutate: done },
    removeOtherIncome: { mutate: done },
  };
  render(
    <RoleProvider role={options.role ?? 'owner'}>
      <PaychecksPage client={client} />
    </RoleProvider>,
  );
  return { calls, user: userEvent.setup() };
}

const list = () => screen.findByRole('region', { name: 'November paychecks' });
const landed = () =>
  screen.findByRole('button', { name: 'It landed — mark received: Nov 20 Main job' });
const sheet = () => screen.getByRole('dialog', { name: 'Main job · Nov 20' });

describe('P6-02 phone "It landed" sheet (spec §6.15)', () => {
  it('opens with the expected amount, the dates and where it goes', async () => {
    const { user } = open();
    await user.click(await landed());

    const amount = within(sheet()).getByRole('textbox', { name: 'Amount that landed' });
    expect(amount).toHaveValue('3225.00');
    expect(amount).toHaveAttribute('inputmode', 'decimal');
    expect(amount).toHaveFocus();
    expect(sheet()).toHaveTextContent('Expected $3,225.00 · last one was $3,272.18');
    expect(sheet()).toHaveTextContent('Into Everyday checking');
    expect(within(sheet()).getByRole('button', { name: 'Wed, Nov 18 (early)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(sheet()).getByRole('button', { name: 'Fri, Nov 20' })).toBeInTheDocument();
  });

  it('marks it received, and shows the new money in and the difference', async () => {
    const { calls, user } = open();
    await user.click(await landed());
    const amount = within(sheet()).getByRole('textbox', { name: 'Amount that landed' });
    await user.clear(amount);
    await user.type(amount, '3,248.60');
    await user.click(within(sheet()).getByRole('button', { name: 'Fri, Nov 20' }));
    await user.click(within(sheet()).getByRole('button', { name: 'Mark received' }));

    expect(calls.mark).toHaveBeenCalledWith({
      id: 'p2',
      receivedCents: 324_860,
      receivedDate: '2026-11-20',
    });
    await waitFor(() => expect(sheet()).toHaveTextContent('November money in is now $7,413.03'));
    expect(sheet()).toHaveTextContent('+$23.60 vs expected');
  });

  it('takes another date', async () => {
    const { calls, user } = open();
    await user.click(await landed());
    await user.click(within(sheet()).getByRole('button', { name: 'Another date' }));
    const date = within(sheet()).getByLabelText('Date received');
    await user.clear(date);
    await user.type(date, '2026-11-17');
    await user.click(within(sheet()).getByRole('button', { name: 'Mark received' }));

    expect(calls.mark).toHaveBeenCalledWith({
      id: 'p2',
      receivedCents: 322_500,
      receivedDate: '2026-11-17',
    });
  });

  it('Undo restores the expected paycheck exactly', async () => {
    const { calls, user } = open();
    const before = (await list()).textContent;
    await user.click(await landed());
    await user.click(within(sheet()).getByRole('button', { name: 'Mark received' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    expect(calls.unmark).toHaveBeenCalledWith({ id: 'p2' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect((await list()).textContent).toBe(before);
  });

  it('keeps the sheet open and says so when it cannot save', async () => {
    const { user } = open({ fail: true });
    await user.click(await landed());
    await user.click(within(sheet()).getByRole('button', { name: 'Mark received' }));

    expect(await within(sheet()).findByRole('alert')).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('closes with the close button, saving nothing', async () => {
    const { calls, user } = open();
    await user.click(await landed());
    await user.click(within(sheet()).getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls.mark).not.toHaveBeenCalled();
  });

  it('is not offered to a view-only member', async () => {
    open({ role: 'view' });
    await list();

    expect(screen.queryByRole('button', { name: /It landed/ })).not.toBeInTheDocument();
  });

  it('leaves the desktop page as it was', async () => {
    const { user } = open({ width: 1440 });
    await list();
    await user.click(screen.getByRole('button', { name: 'Mark Nov 20 Main job received' }));

    expect(screen.getByRole('form', { name: 'Mark received' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
