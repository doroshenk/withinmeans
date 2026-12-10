import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmEmail } from './ConfirmEmail';

const named = (name: string) => Object.assign(new Error(name), { name });

function open(
  confirm: (code: string) => Promise<void> = () => Promise.resolve(),
  over: { sendOnOpen?: boolean } = {},
) {
  const props = {
    ...over,
    email: 'sam@example.com',
    sendCode: vi.fn(() => Promise.resolve()),
    confirm: vi.fn(confirm),
    onConfirmed: vi.fn(),
    onSignOut: vi.fn(),
  };
  render(<ConfirmEmail {...props} />);
  return { ...props, user: userEvent.setup() };
}

describe('H-01 "Check your email"', () => {
  it('emails a code as it opens, and says where it went', async () => {
    const { sendCode } = open();

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText(/sam@example\.com/)).toBeInTheDocument();
    expect(sendCode).toHaveBeenCalledTimes(1);
  });

  it('confirms with the code typed, then goes on', async () => {
    const { user, confirm, onConfirmed } = open();

    await user.type(await screen.findByLabelText('Code'), ' 123456 ');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(confirm).toHaveBeenCalledWith('123456');
    expect(onConfirmed).toHaveBeenCalled();
  });

  it('asks for the code before trying', async () => {
    const { user, confirm } = open();

    await user.click(await screen.findByRole('button', { name: 'Confirm' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter the code from the email.');
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([
    ['CodeMismatchException', "That code isn't right. Check it and try again."],
    ['ExpiredCodeException', 'That code has expired. Send a new one.'],
    ['LimitExceededException', 'Too many attempts. Wait a few minutes and try again.'],
  ])('a wrong code (%s) says so and stays', async (error, message) => {
    const { user, onConfirmed } = open(() => Promise.reject(named(error)));

    await user.type(await screen.findByLabelText('Code'), '111111');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it('sends a new code when asked, and says so', async () => {
    const { user, sendCode } = open();
    await screen.findByLabelText('Code');

    await user.click(screen.getByRole('button', { name: 'Send a new code' }));

    expect(sendCode).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('status')).toHaveTextContent('We sent a new code.');
  });

  it('can sign out instead', async () => {
    const { user, onSignOut } = open();

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(onSignOut).toHaveBeenCalled();
  });
});

describe('H-01 review: codes are a shared, limited resource', () => {
  it('a saved session sends nothing until asked, so reloading sends no email', async () => {
    const { user, sendCode } = open(undefined, { sendOnOpen: false });
    await screen.findByLabelText('Code');

    expect(sendCode).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(sendCode).toHaveBeenCalledTimes(1);
  });

  it('waits a moment before another code can be sent', async () => {
    const { user, sendCode } = open();
    await screen.findByLabelText('Code');

    await user.click(screen.getByRole('button', { name: 'Send a new code' }));

    expect(await screen.findByRole('status')).toHaveTextContent('We sent a new code.');
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeDisabled();
    expect(sendCode).toHaveBeenCalledTimes(2);
  });
});
