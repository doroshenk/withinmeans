import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { PHONE_QUERY, useMediaQuery } from './useMediaQuery';
import { useModal } from './useModal';

interface SheetProps {
  /** The sheet's heading; the form's own heading is hidden there. */
  title: string;
  onClose: () => void;
  /** The sheet stays until a save answers, so that a failure is never missed. */
  saving?: boolean;
  /** A problem the page shows outside the form, which the sheet would cover. */
  problem?: string | null;
  children: ReactNode;
}

/** A form's save that also calls `done` once it has worked. */
export function closing<T>(save: (input: T) => Promise<boolean>, done: () => void) {
  return async (input: T) => {
    const saved = await save(input);
    if (saved) done();
    return saved;
  };
}

/**
 * Spec §6.15: a form that has just been opened. It stands in the page on a desktop, and is a bottom
 * sheet on a phone.
 */
export function FormSheet(props: SheetProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  // Decided when it opens: turning the phone must not remake the form and lose what was typed.
  const [sheet] = useState(phone);
  return sheet ? <Sheet {...props} /> : props.children;
}

/**
 * Spec §6.15: a form that a desktop page always shows. A phone shows a button instead, which opens
 * the form in a bottom sheet.
 */
export function FormOnDemand({
  label,
  open,
  onOpenChange,
  children,
  ...sheet
}: Omit<SheetProps, 'onClose' | 'children'> & {
  /** The button's words. */
  label: string;
  /** Given when something else on the page can open the sheet too. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The form; it calls `done` once it has saved. */
  children: (done: () => void) => ReactNode;
  onClose?: () => void;
}) {
  const phone = useMediaQuery(PHONE_QUERY);
  // Decided once: a window that changes width must not remake a form someone is typing in.
  const [onPhone] = useState(phone);
  const [own, setOwn] = useState(false);
  const shown = open ?? own;
  const show = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  /** Closed by the person, not by a save: whatever the form was saying goes with it. */
  const dismiss = () => {
    show(false);
    sheet.onClose?.();
  };

  if (!onPhone && !shown) return children(() => {});
  return (
    <>
      <button type="button" className="add-dashed" onClick={() => show(true)}>
        {label}
      </button>
      {shown && (
        <Sheet {...sheet} onClose={dismiss}>
          {children(() => show(false))}
        </Sheet>
      )}
    </>
  );
}

function Sheet({ title, onClose, saving = false, problem = null, children }: SheetProps) {
  const id = useId();
  const close = () => {
    if (!saving) onClose();
  };
  const dialog = useModal(close, '.sheet-content input, .sheet-content select', true);
  /** The problem last brought into view. */
  const seen = useRef('');
  // The save button can be a screen below the problem, the form's own or the page's.
  useEffect(() => {
    const alert = dialog.current?.querySelector('[role="alert"]');
    const text = alert?.textContent ?? '';
    // jsdom has no scrolling.
    if (text !== '' && text !== seen.current) alert?.scrollIntoView?.({ block: 'nearest' });
    seen.current = text;
  });
  return (
    <div className="sheet-backdrop">
      <div
        ref={dialog}
        className="sheet form-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
      >
        <div className="sheet-head">
          <h2 id={`${id}-title`}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            disabled={saving}
            onClick={close}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        {problem !== null && (
          <p role="alert" className="error">
            {problem}
          </p>
        )}
        <div className="sheet-content">{children}</div>
      </div>
    </div>
  );
}
