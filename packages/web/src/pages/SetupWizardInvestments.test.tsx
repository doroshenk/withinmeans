import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider } from '../permissions';
import { accountsStub } from './accountsStub';
import { cardsStub } from './cardsStub';
import { categoriesStub } from './categoriesStub';
import { holdingsStub } from './holdingsStub';
import { incomeStub } from './incomeStub';
import { splitsStub } from './splitsStub';
import { paychecksStub } from './paychecksStub';
import { recurringBillsStub } from './recurringBillsStub';
import { SetupWizard, type SetupClient } from './SetupWizard';
import { welcomeStub } from './welcomeStub';

function open(initial: { step: number; status: 'done' | 'skipped' }[] = []) {
  const save = vi.fn(() => Promise.resolve({}));
  const client: SetupClient = {
    setupProgress: { query: () => Promise.resolve(initial) },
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
    holdingsPage: {
      query: () =>
        Promise.resolve({
          today: '2026-11-18',
          cashCents: 15_445,
          holdings: [
            {
              id: 'h1',
              ticker: 'CONY',
              payFrequency: 'monthly' as const,
              sharesMicro: 260_000_000,
              priceCents: 780,
              priceUpdatedOn: '2026-11-18',
            },
          ],
        }),
    },
  };
  render(
    <RoleProvider role="owner">
      <SetupWizard client={client} householdName="The Examples" onExit={() => {}} />
    </RoleProvider>,
  );
  return { user: userEvent.setup(), save };
}

const stepButton = (name: RegExp) => screen.getByRole('button', { name });

describe('P3-01 setup step 7 in the wizard', () => {
  it('shows the investments instead of "Coming soon"', async () => {
    const { user } = open();
    await screen.findByText('Step 1 of 9');

    await user.click(stepButton(/^Investments/));

    expect(await screen.findByRole('list', { name: 'Holdings' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Brokerage cash' })).toHaveValue('154.45');
    expect(screen.queryByText('Coming soon')).not.toBeInTheDocument();
    expect(screen.getByText('Step 7 of 9')).toBeInTheDocument();
  });

  it('is optional: Save & continue saves it and moves on to step 8', async () => {
    const { user, save } = open();
    await screen.findByText('Step 1 of 9');
    await user.click(stepButton(/^Investments/));
    await screen.findByRole('list', { name: 'Holdings' });

    await user.click(screen.getByRole('button', { name: 'Save & continue' }));

    expect(await screen.findByText('Step 8 of 9')).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith({ step: 7, status: 'done' });
  });

  it('can be skipped for now', async () => {
    const { user, save } = open();
    await screen.findByText('Step 1 of 9');
    await user.click(stepButton(/^Investments/));
    await screen.findByRole('list', { name: 'Holdings' });

    await user.click(screen.getByRole('button', { name: 'Skip for now' }));

    expect(save).toHaveBeenCalledWith({ step: 7, status: 'skipped' });
  });
});
