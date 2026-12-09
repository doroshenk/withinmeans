import { useEffect, useRef, useState } from 'react';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])';

/** What names a control: enough to find it again if the page has redrawn it. */
const nameOf = (element: Element) =>
  element.getAttribute('aria-label') ?? element.textContent.trim();

function giveBack(opener: Element | null, findAgain: boolean) {
  if (!(opener instanceof HTMLElement) || opener === document.body) return;
  if (opener.isConnected || !findAgain) return opener.focus();
  // A button that was replaced while the dialog was open is found by its name.
  [...document.querySelectorAll<HTMLElement>('button')]
    .find((button) => nameOf(button) === nameOf(opener))
    ?.focus();
}

/** Escape closes, Tab stays inside, and closing returns to whatever opened it. */
export function useModal(
  onClose: () => void,
  initialFocus: string,
  /** For a dialog that takes the place of the button that opened it. */
  findAgain = false,
) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  // Read while rendering: a field with `autoFocus` has taken the focus by the time effects run.
  const [opener] = useState(() => document.activeElement);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const box = dialog.current;
    // A field that asked for the focus keeps it.
    if (box !== null && !box.contains(document.activeElement)) {
      (
        box.querySelector<HTMLElement>(initialFocus) ?? box.querySelector<HTMLElement>(FOCUSABLE)
      )?.focus();
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
      if (event.key !== 'Tab' || dialog.current === null) return;
      const inside = [...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = inside[0];
      const last = inside.at(-1);
      const at = document.activeElement;
      const leaving = !dialog.current.contains(at) || at === (event.shiftKey ? first : last);
      if (!leaving) return;
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      giveBack(opener, findAgain);
    };
  }, [initialFocus, opener, findAgain]);
  return dialog;
}
