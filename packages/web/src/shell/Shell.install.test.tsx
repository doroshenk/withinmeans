import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoleProvider } from '../permissions';
import { Shell } from './Shell';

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

/** What Chrome fires when the app can be installed: the event keeps the prompt until it is wanted. */
function offerInstall(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

function renderShell() {
  render(
    <RoleProvider role="owner">
      <Shell route="dashboard" onNavigate={() => {}}>
        <p>page body</p>
      </Shell>
    </RoleProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('P6-07: installing the app (spec §8, "Installable as a PWA")', () => {
  it('offers nothing until the browser says the app can be installed', () => {
    setWidth(1440);
    renderShell();

    expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
  });

  it('offers "Install app" in the sidebar once the browser says so, and keeps the prompt for the click', async () => {
    setWidth(1440);
    renderShell();
    const event = offerInstall();

    expect(event.defaultPrevented).toBe(true);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Install app' }));
    expect(event.prompt).toHaveBeenCalledTimes(1);
  });

  it('puts "Install app" in the More menu on a phone', async () => {
    setWidth(390);
    renderShell();
    offerInstall();
    const user = userEvent.setup();

    expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('navigation', { name: 'Tabs' })).getByText('More'));
    expect(
      within(screen.getByRole('menu', { name: 'More' })).getByRole('menuitem', {
        name: 'Install app',
      }),
    ).toBeInTheDocument();
  });

  it('stops offering it once the app is installed', async () => {
    setWidth(1440);
    renderShell();
    offerInstall();
    await screen.findByRole('button', { name: 'Install app' });

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });

    expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
  });

  it('takes the offer down after any answer: a used prompt cannot be shown again', async () => {
    setWidth(1440);
    renderShell();
    offerInstall('dismissed');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Install app' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument(),
    );
    // The browser offers again later, with a fresh event.
    offerInstall();
    expect(screen.getByRole('button', { name: 'Install app' })).toBeInTheDocument();
  });

  it('takes the offer down if the prompt cannot be shown', async () => {
    setWidth(1440);
    renderShell();
    const event = offerInstall();
    event.prompt.mockRejectedValueOnce(new Error('InvalidStateError'));

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Install app' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument(),
    );
  });
});
