import { useEffect, useRef, useState, type FormEvent } from 'react';
import { authErrorMessage } from '../auth/errors';

export interface ConfirmEmailProps {
  /** Where the code went, when known. */
  email?: string | undefined;
  /** Emails a new code (Cognito sends it). */
  sendCode: () => Promise<void>;
  confirm: (code: string) => Promise<void>;
  onConfirmed: () => void;
  onSignOut?: (() => void) | undefined;
}

/** Words for a failed confirm or send; an expired code can be replaced right here. */
function problemWith(error: unknown): string {
  if (error instanceof Error && error.name === 'ExpiredCodeException') {
    return 'That code has expired. Send a new one.';
  }
  return authErrorMessage(error);
}

/**
 * H-01: a new login confirms its email before it reaches any household data. A code is emailed
 * as the screen opens; "Send a new code" sends another. The form only: the caller lays it out.
 */
export function ConfirmEmail({
  email,
  sendCode,
  confirm,
  onConfirmed,
  onSignOut,
}: ConfirmEmailProps) {
  const [problem, setProblem] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  // One email as the screen opens, even when React runs the effect twice in development.
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    sendCode().catch((error: unknown) => setProblem(problemWith(error)));
  }, [sendCode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '').trim();
    setNotice(undefined);
    if (code === '') {
      setProblem('Enter the code from the email.');
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      await confirm(code);
      onConfirmed();
    } catch (error) {
      setProblem(problemWith(error));
    } finally {
      setBusy(false);
    }
  }

  async function sendAnother() {
    setProblem(undefined);
    setNotice(undefined);
    try {
      await sendCode();
      setNotice('We sent a new code.');
    } catch (error) {
      setProblem(problemWith(error));
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="form" noValidate>
      <h1>Check your email</h1>
      <p>
        {`We sent a code to ${email ?? 'your email address'}. Enter it to confirm this login before you start.`}
      </p>
      <label>
        Code
        <input name="code" inputMode="numeric" autoComplete="one-time-code" />
      </label>
      {problem !== undefined && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      {notice !== undefined && <p role="status">{notice}</p>}
      <button type="submit" className="button" disabled={busy}>
        Confirm
      </button>
      <button type="button" className="link" onClick={() => void sendAnother()}>
        Send a new code
      </button>
      {onSignOut && (
        <button type="button" className="link" onClick={onSignOut}>
          Sign out
        </button>
      )}
    </form>
  );
}
