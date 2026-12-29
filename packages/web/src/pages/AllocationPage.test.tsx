import { SPLIT_PRESETS, type SplitSet, type SplitSettingItem } from '@withinmeans/domain';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import type { AllocationClient, AllocationData } from './allocation/types';
import { AllocationPage } from './AllocationPage';
import { incomeStub } from './incomeStub';
import { splitsStub } from './splitsStub';

const balanced = SPLIT_PRESETS[0]?.splits as SplitSet;
const older: SplitSet = {
  ...balanced,
  options: {
    savings: 50,
    checking: 20,
    reinvest_weekly: 15,
    reinvest_monthly: 15,
    reinvest_quarterly: 0,
  },
};

const rows = (effectiveYm: string, splits: SplitSet): SplitSettingItem[] =>
  (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
    effectiveYm,
    incomeType,
    split: splits[incomeType],
  }));

const data: AllocationData = {
  currentYm: '2026-11',
  startYm: '2026-09',
  settings: [...rows('2026-09', older), ...rows('2026-10', balanced)],
  income: { options: 96_000, weekly: 27_873, monthly: 67_445, quarterly: 0 },
};

function open(over: Partial<AllocationData> = {}, role: Role = 'owner') {
  const client: AllocationClient = {
    ...splitsStub,
    ...incomeStub,
    allocationPage: { query: vi.fn(() => Promise.resolve({ ...data, ...over })) },
    saveSplits: { mutate: vi.fn(() => Promise.resolve({})) },
  };
  render(
    <RoleProvider role={role}>
      <AllocationPage client={client} />
    </RoleProvider>,
  );
  return { user: userEvent.setup(), client };
}

const card = (name: string) => screen.findByRole('region', { name: `${name} split` });
const percent = (region: HTMLElement, bucket: string) =>
  within(region).getByRole('spinbutton', { name: `${bucket} percent` });

async function type(
  user: ReturnType<typeof userEvent.setup>,
  box: HTMLElement,
  value: string,
): Promise<void> {
  await user.clear(box);
  await user.type(box, value);
}

describe('P3-05 Allocation settings', () => {
  it('shows a split for each income type, previewed with this month’s income', async () => {
    open();

    const options = await card('Options premiums');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Where your investment income goes',
    );
    expect(options).toHaveTextContent('Preview with November’s $960.00');
    expect(percent(options, 'Long-term savings')).toHaveValue(40);
    expect(within(options).getByRole('slider', { name: 'Long-term savings' })).toHaveValue('40');
    expect(options).toHaveTextContent('$384.00');
    expect(options).toHaveTextContent('100% ✓');
    expect(await card('Weekly dividends')).toHaveTextContent('$278.73');
    expect(await card('Monthly dividends')).toHaveTextContent('$337.22');
    expect(screen.getByText('All splits add up')).toBeInTheDocument();
  });

  it('Each type’s four percentages must total 100; the remainder shows live', async () => {
    const { user } = open();
    const options = await card('Options premiums');
    const save = screen.getByRole('button', { name: 'Save splits' });

    await type(user, percent(options, 'Checking'), '0');
    expect(options).toHaveTextContent('20% left to assign');
    expect(save).toBeDisabled();
    expect(screen.queryByText('All splits add up')).not.toBeInTheDocument();

    await type(user, percent(options, 'Checking'), '50');
    expect(options).toHaveTextContent('30% over');
    expect(save).toBeDisabled();

    fireEvent.change(within(options).getByRole('slider', { name: 'Checking' }), {
      target: { value: '20' },
    });
    expect(options).toHaveTextContent('100% ✓');
    expect(percent(options, 'Checking')).toHaveValue(20);
    expect(save).toBeEnabled();
  });

  it('an empty box counts as nothing', async () => {
    const { user } = open();
    const options = await card('Options premiums');

    await user.clear(percent(options, 'Checking'));

    expect(options).toHaveTextContent('20% left to assign');
  });

  it('saves from next month by default, and says so', async () => {
    const { user, client } = open();
    const options = await card('Options premiums');
    expect(screen.getByRole('combobox', { name: 'Apply from' })).toHaveDisplayValue(
      'December onward',
    );
    await type(user, percent(options, 'Checking'), '10');
    await type(user, percent(options, 'Long-term savings'), '50');

    await user.click(screen.getByRole('button', { name: 'Save splits' }));

    expect(client.saveSplits.mutate).toHaveBeenCalledWith({
      applyFrom: 'next',
      splits: {
        ...balanced,
        options: {
          savings: 50,
          checking: 10,
          reinvest_weekly: 20,
          reinvest_monthly: 20,
          reinvest_quarterly: 0,
        },
      },
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saved. Applies from December. November keeps its splits.',
    );
    expect(client.allocationPage.query).toHaveBeenCalledTimes(2);
  });

  it('can apply from this month too', async () => {
    const { user, client } = open();
    await card('Options premiums');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Apply from' }), 'November too');
    await user.click(screen.getByRole('button', { name: 'Save splits' }));

    expect(client.saveSplits.mutate).toHaveBeenCalledWith({ applyFrom: 'this', splits: balanced });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saved. Applies to November and every month after.',
    );
  });

  it('shows the splits by month', async () => {
    open();

    const history = await screen.findByRole('table', { name: 'Splits by month' });
    const [, december, november, october, september] = within(history).getAllByRole('row');
    expect(december).toHaveTextContent('December 2026');
    expect(december).toHaveTextContent('Upcoming · uses today’s splits');
    expect(november).toHaveTextContent('40 · 20 · 20 · 20');
    expect(october).toHaveTextContent('Splits changed');
    expect(september).toHaveTextContent('50 · 20 · 15 · 15');
  });

  it('with no splits yet, fills in Balanced and saves it from the first month', async () => {
    const { user, client } = open({ settings: [], startYm: '2026-11' });

    const options = await card('Options premiums');
    expect(
      screen.getByText(
        'No splits yet. The Balanced preset is filled in: adjust it and save. It applies from November 2026.',
      ),
    ).toBeInTheDocument();
    expect(percent(options, 'Long-term savings')).toHaveValue(40);
    expect(screen.queryByRole('combobox', { name: 'Apply from' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save splits' }));

    expect(client.saveSplits.mutate).toHaveBeenCalledWith({ applyFrom: 'this', splits: balanced });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
  });

  it('a view-only member sees the splits without editing controls', async () => {
    open({}, 'view');

    const options = await card('Options premiums');
    expect(options).toHaveTextContent('40%');
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save splits' })).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Splits by month' })).toBeInTheDocument();
  });

  it('a view-only member with no splits is told who sets them', async () => {
    open({ settings: [] }, 'view');

    expect(
      await screen.findByText('No splits yet. The owner or a full member will set them up.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('shows the API’s reason when saving fails, and keeps what was typed', async () => {
    const { user, client } = open();
    client.saveSplits.mutate = vi.fn(() =>
      Promise.reject(
        Object.assign(new Error('That month is closed'), {
          name: 'TRPCClientError',
          data: { code: 'CONFLICT' },
        }),
      ),
    );
    const options = await card('Options premiums');
    await type(user, percent(options, 'Checking'), '10');
    await type(user, percent(options, 'Long-term savings'), '50');

    await user.click(screen.getByRole('button', { name: 'Save splits' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That month is closed');
    expect(percent(options, 'Checking')).toHaveValue(10);
  });

  it('says when a save worked but the page could not refresh', async () => {
    const { user, client } = open();
    await card('Options premiums');
    client.allocationPage.query = vi.fn(() => Promise.reject(new Error('offline')));

    await user.click(screen.getByRole('button', { name: 'Save splits' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Saved, but this page couldn’t');
    // Review finding: what is shown is stale, so another save could skip “Apply from”.
    expect(screen.getByRole('button', { name: 'Save splits' })).toBeDisabled();
  });

  it('says when it cannot load', async () => {
    const client: AllocationClient = {
      ...splitsStub,
      allocationPage: { query: () => Promise.reject(new Error('offline')) },
    };
    render(<AllocationPage client={client} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  });
});

describe('F-04 quarterly dividends and reinvest quarterly', () => {
  it('shows four splits, each with five percentages, quarterly going all to reinvest quarterly', async () => {
    open({ income: { ...data.income, quarterly: 12_000 } });

    const quarterly = await card('Quarterly dividends');
    expect(percent(quarterly, 'Reinvest · quarterly payers')).toHaveValue(100);
    expect(percent(quarterly, 'Long-term savings')).toHaveValue(0);
    expect(quarterly).toHaveTextContent('Preview with November’s $120.00');
    const options = await card('Options premiums');
    expect(within(options).getAllByRole('spinbutton')).toHaveLength(5);
    expect(percent(options, 'Reinvest · quarterly payers')).toHaveValue(0);
  });

  it('saves the fifth percentage and the quarterly splits', async () => {
    const { user, client } = open();
    const options = await card('Options premiums');

    await type(user, percent(options, 'Reinvest · monthly payers'), '10');
    await type(user, percent(options, 'Reinvest · quarterly payers'), '10');
    await user.click(screen.getByRole('button', { name: 'Save splits' }));

    expect(client.saveSplits.mutate).toHaveBeenCalledWith({
      applyFrom: 'next',
      splits: {
        ...balanced,
        options: {
          savings: 40,
          checking: 20,
          reinvest_weekly: 20,
          reinvest_monthly: 10,
          reinvest_quarterly: 10,
        },
        quarterly: {
          savings: 0,
          checking: 0,
          reinvest_weekly: 0,
          reinvest_monthly: 0,
          reinvest_quarterly: 100,
        },
      },
    });
  });

  it('the history shows five figures for each split', async () => {
    open();

    const history = await screen.findByRole('table', { name: 'Splits by month' });
    const [header, , november] = within(history).getAllByRole('row');
    expect(header).toHaveTextContent('Quarterly');
    expect(november).toHaveTextContent('40 · 20 · 20 · 20 · 0');
    expect(november).toHaveTextContent('0 · 0 · 0 · 0 · 100');
  });
});
