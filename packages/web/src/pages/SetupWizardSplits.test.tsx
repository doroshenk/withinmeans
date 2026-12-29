import { SPLIT_PRESETS, type SplitSet } from '@withinmeans/domain';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider, type Role } from '../permissions';
import { accountsStub } from './accountsStub';
import type { AllocationData } from './allocation/types';
import { cardsStub } from './cardsStub';
import { categoriesStub } from './categoriesStub';
import { holdingsStub } from './holdingsStub';
import { paychecksStub } from './paychecksStub';
import { recurringBillsStub } from './recurringBillsStub';
import { SetupWizard, type SetupClient } from './SetupWizard';
import { incomeStub } from './incomeStub';
import { splitsStub } from './splitsStub';
import { welcomeStub } from './welcomeStub';

const balanced = SPLIT_PRESETS[0]?.splits as SplitSet;
const empty: AllocationData = {
  currentYm: '2026-11',
  startYm: '2026-11',
  settings: [],
  income: { options: 0, weekly: 0, monthly: 0, quarterly: 0 },
};
const existing: AllocationData = {
  ...empty,
  settings: (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
    effectiveYm: '2026-11',
    incomeType,
    split: balanced[incomeType],
  })),
};

async function openStep(data: AllocationData = empty, role: Role = 'owner') {
  const save = vi.fn(() => Promise.resolve({}));
  const start = vi.fn(() => Promise.resolve({}));
  const client: SetupClient = {
    setupProgress: { query: () => Promise.resolve([]) },
    saveSetupStep: { mutate: save },
    ...accountsStub,
    ...cardsStub,
    ...categoriesStub,
    ...recurringBillsStub,
    ...paychecksStub,
    ...welcomeStub,
    ...holdingsStub,
    ...splitsStub,
    ...incomeStub,
    allocationPage: { query: () => Promise.resolve(data) },
    saveStartingSplits: { mutate: start },
  };
  render(
    <RoleProvider role={role}>
      <SetupWizard client={client} householdName="The Examples" onExit={() => {}} />
    </RoleProvider>,
  );
  const user = userEvent.setup();
  await screen.findByText('Step 1 of 9');
  await user.click(
    within(screen.getByRole('navigation', { name: 'Setup steps' })).getByRole('button', {
      name: /Where income goes/,
    }),
  );
  return { user, save, start, client };
}

const preset = (name: string) => screen.findByRole('radio', { name: new RegExp(`^${name}`) });

describe('P3-05 setup step 8', () => {
  it('offers the three presets with their numbers, Balanced picked', async () => {
    await openStep();

    expect(await preset('Balanced')).toBeChecked();
    expect(await preset('Build savings')).not.toBeChecked();
    expect(await preset('Reinvest more')).not.toBeChecked();
    expect(screen.getByRole('radiogroup', { name: 'Starting splits' })).toHaveTextContent(
      'Options 60 · 20 · 10 · 10',
    );
    expect(screen.queryByText('Coming soon')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip for now' })).not.toBeInTheDocument();
  });

  it('Save & continue saves the picked preset, then the step', async () => {
    const { user, save, start } = await openStep();

    await user.click(await preset('Build savings'));
    await user.click(screen.getByRole('button', { name: 'Save & continue' }));

    expect(await screen.findByText('Step 9 of 9')).toBeInTheDocument();
    expect(start).toHaveBeenCalledWith({ preset: 'build_savings' });
    expect(save).toHaveBeenCalledWith({ step: 8, status: 'done' });
  });

  it('splits that are already there are shown and left alone', async () => {
    const { user, save, start } = await openStep(existing);

    expect(await screen.findByText(/Your splits are set/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Your splits' })).toHaveTextContent(
      'Options premiums 40 · 20 · 20 · 20',
    );
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save & continue' }));

    expect(await screen.findByText('Step 9 of 9')).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith({ step: 8, status: 'done' });
  });

  it('stays on the step when the splits cannot be saved', async () => {
    const { user, save, start } = await openStep();
    start.mockImplementation(() => Promise.reject(new Error('boom')));
    await preset('Balanced');

    await user.click(screen.getByRole('button', { name: 'Save & continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByText('Step 8 of 9')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('a view-only member is told who sets them, and moves on without saving', async () => {
    const { user, save, start } = await openStep(empty, 'view');

    expect(
      await screen.findByText('No splits yet. The owner or a full member will set them up.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next →' }));

    expect(save).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('review finding: cannot continue before the presets are shown', async () => {
    const { client, user, start, save } = await openStep();
    await preset('Balanced');
    client.allocationPage.query = () => new Promise<AllocationData>(() => {});
    const go = (name: RegExp) =>
      user.click(
        within(screen.getByRole('navigation', { name: 'Setup steps' })).getByRole('button', {
          name,
        }),
      );

    await go(/Investments/);
    await go(/Where income goes/);

    expect(screen.getByRole('button', { name: 'Save & continue' })).toBeDisabled();
    expect(start).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('says when the splits cannot load', async () => {
    const offline: AllocationData = empty;
    const { client, user } = await openStep(offline);
    client.allocationPage.query = () => Promise.reject(new Error('offline'));

    await user.click(screen.getByRole('button', { name: /Back/ }));
    await user.click(
      within(screen.getByRole('navigation', { name: 'Setup steps' })).getByRole('button', {
        name: /Where income goes/,
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('button', { name: 'Save & continue' })).toBeDisabled();
  });
});
