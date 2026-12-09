import { useCallback, useEffect, useState } from 'react';

/** Chrome and Edge's install prompt; Safari has none (it installs from its Share menu). */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Spec §8: the app can be installed to the home screen. The browser fires `beforeinstallprompt` when
 * it can be; the event is kept until the person asks, from a button, and dropped once installed.
 * `install` is undefined while there is nothing to offer.
 */
export function useInstallPrompt(): { install: (() => void) | undefined } {
  const [offer, setOffer] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onOffer = (event: Event) => {
      // Stop the browser's own mini-bar: the button below is the invitation.
      event.preventDefault();
      setOffer(event as InstallPromptEvent);
    };
    const onInstalled = () => setOffer(null);
    window.addEventListener('beforeinstallprompt', onOffer);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onOffer);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = useCallback(() => {
    if (offer === null) return;
    void offer
      .prompt()
      .then(() => offer.userChoice)
      .then(({ outcome }) => {
        // An event can be prompted once: after "not now" the browser fires a new one later.
        if (outcome === 'accepted') setOffer(null);
      });
  }, [offer]);

  return { install: offer === null ? undefined : install };
}
