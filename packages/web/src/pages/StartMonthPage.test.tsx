import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { StartMonthData } from '@withinmeans/domain';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { onAPhone } from '../testPhone';
import type { StartMonthClient } from './startMonth/types';
import { startDecember } from './startMonthFixture';
import { StartMonthPage } from './StartMonthPage';

async function open(
  options: { start?: StartMonthData | null; role?: Role; fail?: boolean; loadFails?: boolean } = {},
) {
  const start = options.start === undefined ? startDecember : options.start;
  const mutate = vi.fn<StartMonthClient['startMonth']['mutate']>(() =>
    options.fail === true
      ? Promise.reject(new Error('boom'))
      : Promise.resolve({ from: '2026-11', to: '2026-12' }),
  );
  const onNavigate = vi.fn();
  render(
    <RoleProvider role={options.role ?? 'owner'}>
      <StartMonthPage
        onNavigate={onNavigate}
        client={{
          startMonthPage: {
            query: () =>
              options.loadFails === true
                ? Promise.reject(new Error('boom'))
                : Promise.resolve({ today: '2026-11-30', start }),
          },
          startMonth: { mutate },
        }}
      />
    </RoleProvider>,
  );
  const user = userEvent.setup();
  return { user, mutate, onNavigate };
}

const loaded = () => screen.findByRole('heading', { level: 1, name: 'Start December 2026' });
const choices = (name: string) => within(screen.getByRole('group', { name }));
const press = (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) =>
  user.click(screen.getByRole('button', { name }));

describe('P4-06 Start a new month: wrap up (design/StartMonth.png)', () => {
  it('shows the four steps, starting on the wrap-up', async () => {
    await open();
    await loaded();

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('button');
    expect(steps.map((s) => s.textContent)).toEqual([
      expect.stringContaining('Wrap up November'),
      expect.stringContaining('What carries over'),
      expect.stringContaining('December preview'),
      expect.stringContaining('Start December'),
    ]);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('heading', { name: 'Wrap up November' })).toBeInTheDocument();
    expect(screen.getByText('0 of 4 handled')).toBeInTheDocument();
    expect(screen.getByText(/leave alone moves to December/)).toBeInTheDocument();
  });

  it('counts the choices, and a second click takes one back', async () => {
    const { user } = await open();
    await loaded();
    const water = () => choices('Water & sewer').getByRole('button', { name: 'Paid' });

    await user.click(water());
    await user.click(choices('Tire rotation').getByRole('button', { name: 'Move to Dec' }));
    expect(screen.getByText('2 of 4 handled')).toBeInTheDocument();
    expect(water()).toHaveAttribute('aria-pressed', 'true');

    await user.click(water());
    expect(water()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('1 of 4 handled')).toBeInTheDocument();
  });

  it('marks every bill paid at once', async () => {
    const { user } = await open();
    await loaded();

    await press(user, 'Mark all paid');

    expect(screen.getByText('3 of 4 handled')).toBeInTheDocument();
  });

  it('says what else is open, with links to deal with it', async () => {
    const { user, onNavigate } = await open();
    await loaded();

    expect(screen.getByText('Gas card')).toBeInTheDocument();
    expect(screen.getByText('Weeks 3 and 4')).toBeInTheDocument();
    expect(screen.getByText(/\$277\.14 carries into December/)).toBeInTheDocument();
    await press(user, 'Enter balance');
    expect(onNavigate).toHaveBeenLastCalledWith('bills', '2026-11');
    await press(user, 'Enter money moves');
    // F-02: the moves are on Weekly allocation (was Investment income).
    expect(onNavigate).toHaveBeenLastCalledWith('weekly-allocation', '2026-11');
  });
});

describe('P4-06 Start a new month: carry-overs, preview and start', () => {
  it('shows what each bucket and card carries over', async () => {
    const { user } = await open();
    await loaded();

    await press(user, 'Review carry-overs');

    const carried = screen.getByRole('region', { name: 'What carries over' });
    expect(carried).toHaveTextContent('Long-term savings');
    expect(carried).toHaveTextContent('$71.76');
    expect(carried).toHaveTextContent('$277.14');
    expect(carried).toHaveTextContent('Everyday card');
    expect(carried).toHaveTextContent('$187.43');
  });

  it('previews December’s bills, paychecks and splits, with what moved', async () => {
    const { user } = await open();
    await loaded();
    await user.click(choices('Lawn supplies').getByRole('button', { name: 'Didn’t happen' }));

    await press(user, 'Review carry-overs');
    await press(user, 'Preview December');

    const preview = screen.getByRole('region', { name: 'December preview' });
    expect(preview).toHaveTextContent('Water & sewer');
    expect(preview).toHaveTextContent('Moved from November');
    expect(preview).not.toHaveTextContent('Lawn supplies');
    expect(preview).toHaveTextContent('Fri, Dec 4');
    expect(preview).toHaveTextContent('40%');
  });

  it('notes a month with three paydays', async () => {
    const third = {
      ...(startDecember.nextPaychecks[0] as StartMonthData['nextPaychecks'][number]),
      expectedDate: '2026-12-25',
    };
    const { user } = await open({
      start: { ...startDecember, nextPaychecks: [...startDecember.nextPaychecks, third] },
    });
    await loaded();

    await press(user, /Step 3/);

    expect(screen.getByText('Main job: 3 paydays')).toBeInTheDocument();
  });

  it('sends the choices and says December has started', async () => {
    const { user, mutate, onNavigate } = await open();
    await loaded();
    await user.click(choices('Water & sewer').getByRole('button', { name: 'Paid' }));
    const pay = choices('Main job, Fri, Nov 20');
    await user.click(pay.getByRole('button', { name: 'Received' }));
    const form = screen.getByRole('form', { name: 'Mark received' });
    const amount = within(form).getByLabelText('Amount received');
    await user.clear(amount);
    await user.type(amount, '3,248.60');
    await user.click(within(form).getByRole('button', { name: 'Confirm received' }));
    expect(screen.getByText(/Received \$3,248\.60/)).toBeInTheDocument();

    await press(user, /Step 4/);
    await press(user, 'Start December');

    expect(mutate).toHaveBeenCalledWith({
      from: '2026-11',
      bills: [{ id: 'b-water', choice: 'paid' }],
      paychecks: [
        { id: 'p-20', choice: 'received', receivedCents: 324_860, receivedDate: '2026-11-20' },
      ],
    });
    expect(await screen.findByRole('status')).toHaveTextContent('December has started');
    await press(user, 'Go to December’s bills');
    expect(onNavigate).toHaveBeenCalledWith('bills', '2026-12');
  });

  it('stays on the last step and says so when it fails', async () => {
    const { user } = await open({ fail: true });
    await loaded();

    await press(user, /Step 4/);
    await press(user, 'Start December');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start December' })).toBeEnabled();
  });
});

describe('P4-06 Start a new month: nothing to do', () => {
  it('says when there is no month to start', async () => {
    await open({ start: null });

    expect(
      await screen.findByRole('heading', { name: 'Nothing to start yet' }),
    ).toBeInTheDocument();
  });

  it('shows an error when it cannot load', async () => {
    await open({ loadFails: true });

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('T21: gives a view-only member no way to start or choose', async () => {
    await open({ role: 'view' });
    await loaded();

    expect(
      screen.queryByRole('button', { name: /Paid|Move to|Start December|Mark all/ }),
    ).toBeNull();
  });
});

describe('P6-05 Start month’s "Mark received" at 390px', () => {
  onAPhone();

  it('opens in a bottom sheet', async () => {
    const { user } = await open();
    await loaded();
    const pay = choices('Main job, Fri, Nov 20');
    await user.click(pay.getByRole('button', { name: 'Received' }));

    expect(
      within(screen.getByRole('dialog', { name: 'Mark received' })).getByRole('form'),
    ).toBeInTheDocument();
  });
});
