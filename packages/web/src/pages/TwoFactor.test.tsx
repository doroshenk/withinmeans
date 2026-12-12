import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TwoFactorClient } from '../auth/types';
import { TwoFactor } from './TwoFactor';

const wrongCode = () =>
  Object.assign(new Error('Code mismatch'), { name: 'EnableSoftwareTokenMFAException' });

function fake(on: boolean, overrides: Partial<TwoFactorClient> = {}): TwoFactorClient {
  return {
    status: vi.fn(() => Promise.resolve(on)),
    start: vi.fn(() => Promise.resolve('JBSWY3DPEHPK3PXP')),
    finish: vi.fn((code: string) =>
      code === '123456' ? Promise.resolve() : Promise.reject(wrongCode()),
    ),
    turnOff: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

function open(twoFactor: TwoFactorClient, onBack = vi.fn()) {
  render(<TwoFactor twoFactor={twoFactor} email="sam@example.com" onBack={onBack} />);
  return { user: userEvent.setup(), onBack };
}

describe('H-09: the two-step sign-in screen', () => {
  it('turning it on shows a QR code and the key, and needs a valid code', async () => {
    const twoFactor = fake(false);
    const { user } = open(twoFactor);

    expect(await screen.findByText('Two-step sign-in is off.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turn on' }));

    expect(
      await screen.findByRole('img', { name: 'QR code for your authenticator app' }),
    ).toBeInTheDocument();
    // The key, in groups of four, for typing in by hand.
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Code'), '000000');
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("That code isn't right.");
    expect(screen.queryByText('Two-step sign-in is on.')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Code'));
    await user.type(screen.getByLabelText('Code'), '123 456');
    await user.click(screen.getByRole('button', { name: 'Turn on' }));

    expect(await screen.findByText('Two-step sign-in is on.')).toBeInTheDocument();
    expect(twoFactor.finish).toHaveBeenLastCalledWith('123456');
  });

  it('an empty code is not sent', async () => {
    const twoFactor = fake(false);
    const { user } = open(twoFactor);

    await user.click(await screen.findByRole('button', { name: 'Turn on' }));
    await screen.findByLabelText('Code');
    await user.click(screen.getByRole('button', { name: 'Turn on' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter the code from your authenticator app.',
    );
    expect(twoFactor.finish).not.toHaveBeenCalled();
  });

  it('Cancel during setup leaves it off', async () => {
    const { user } = open(fake(false));

    await user.click(await screen.findByRole('button', { name: 'Turn on' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('Two-step sign-in is off.')).toBeInTheDocument();
  });

  it('turning it off asks first', async () => {
    const twoFactor = fake(true);
    const { user } = open(twoFactor);

    expect(await screen.findByText('Two-step sign-in is on.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    await user.click(await screen.findByRole('button', { name: 'Keep it on' }));
    expect(twoFactor.turnOff).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    await user.click(await screen.findByRole('button', { name: 'Yes, turn it off' }));

    expect(await screen.findByText('Two-step sign-in is off.')).toBeInTheDocument();
    expect(twoFactor.turnOff).toHaveBeenCalledOnce();
  });

  it.each([
    ['reading it', { status: () => Promise.reject(new Error('down')) }, []],
    ['starting setup', { start: () => Promise.reject(new Error('down')) }, ['Turn on']],
    [
      'turning it off',
      { turnOff: () => Promise.reject(new Error('down')) },
      ['Turn off', 'Yes, turn it off'],
    ],
  ] as const)('a failure while %s shows a generic error', async (_name, overrides, clicks) => {
    const on = clicks[0] === 'Turn off';
    const { user } = open(fake(on, overrides));

    for (const name of clicks) await user.click(await screen.findByRole('button', { name }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
  });

  it('Back leaves the screen', async () => {
    const { user, onBack } = open(fake(false));

    await user.click(await screen.findByRole('button', { name: 'Back' }));

    expect(onBack).toHaveBeenCalledOnce();
  });
});
