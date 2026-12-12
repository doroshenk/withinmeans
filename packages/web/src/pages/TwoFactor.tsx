import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { authErrorMessage, GENERIC_ERROR } from '../auth/errors';
import type { TwoFactorClient } from '../auth/types';
import { cleanCode, EMPTY_CODE } from './SignIn';

export interface TwoFactorProps {
  twoFactor: TwoFactorClient;
  /** The signed-in login's email: the name the authenticator app shows. */
  email?: string | undefined;
  onBack: () => void;
}

type State =
  | { kind: 'loading' }
  | { kind: 'off' }
  | { kind: 'setup'; secret: string }
  | { kind: 'on' }
  | { kind: 'confirm-off' };

/** The link an authenticator app reads from the QR code (the "Key URI" format). */
function otpauthUri(secret: string, email: string | undefined): string {
  const issuer = 'Within Means';
  const label = email === undefined ? issuer : `${issuer}:${email}`;
  return `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
}

/** The QR code, drawn here as SVG so the secret never leaves the browser. */
function QrCode({ text }: { text: string }) {
  const cells = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const size = qr.getModuleCount();
    const dark: string[] = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (qr.isDark(row, col)) dark.push(`M${col + 4} ${row + 4}h1v1h-1z`);
      }
    }
    return { size: size + 8, path: dark.join('') };
  }, [text]);
  return (
    <svg
      className="qr-code"
      role="img"
      aria-label="QR code for your authenticator app"
      viewBox={`0 0 ${cells.size} ${cells.size}`}
      shapeRendering="crispEdges"
    >
      <rect width={cells.size} height={cells.size} fill="#fff" />
      <path d={cells.path} fill="#000" />
    </svg>
  );
}

/**
 * H-09: a member's own two-step sign-in with an authenticator app. Turning it on shows a QR code
 * (and the key, to type in by hand) and needs a code from the app; turning it off asks first.
 * The form only: the caller lays it out. No artboard; it follows the sign-in screens.
 */
export function TwoFactor({ twoFactor, email, onBack }: TwoFactorProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    twoFactor.status().then(
      (on) => !cancelled && setState({ kind: on ? 'on' : 'off' }),
      () => !cancelled && setProblem(GENERIC_ERROR),
    );
    return () => {
      cancelled = true;
    };
  }, [twoFactor]);

  /** Runs a step; a failure shows `describe`'s words (generic unless a code was checked). */
  async function attempt(
    step: () => Promise<void>,
    describe: (error: unknown) => string = () => GENERIC_ERROR,
  ) {
    setBusy(true);
    setProblem(undefined);
    try {
      await step();
    } catch (error) {
      setProblem(describe(error));
    } finally {
      setBusy(false);
    }
  }

  function turnOn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = cleanCode(new FormData(event.currentTarget).get('code'));
    if (code === '') {
      setProblem(EMPTY_CODE);
      return;
    }
    void attempt(async () => {
      await twoFactor.finish(code);
      setState({ kind: 'on' });
    }, authErrorMessage);
  }

  const alert = problem !== undefined && (
    <p role="alert" className="error">
      {problem}
    </p>
  );
  const back = (
    <button type="button" className="link" onClick={onBack}>
      Back
    </button>
  );

  if (state.kind === 'setup') {
    return (
      <form onSubmit={turnOn} className="form" noValidate>
        <h1>Two-step sign-in</h1>
        <p>
          Scan this code with an authenticator app (such as Google Authenticator, Microsoft
          Authenticator or 1Password), then enter the 6-digit code it shows.
        </p>
        <QrCode text={otpauthUri(state.secret, email)} />
        <p>
          Can’t scan it? Enter this key in the app:{' '}
          <code className="qr-key">{state.secret.match(/.{1,4}/g)?.join(' ')}</code>
        </p>
        <label>
          Code
          <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} />
        </label>
        {alert}
        <button type="submit" className="button" disabled={busy}>
          Turn on
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setProblem(undefined);
            setState({ kind: 'off' });
          }}
        >
          Cancel
        </button>
      </form>
    );
  }

  return (
    <div className="form">
      <h1>Two-step sign-in</h1>
      {state.kind === 'loading' && problem === undefined && <p role="status">Loading…</p>}
      {state.kind === 'off' && (
        <>
          <p>Two-step sign-in is off.</p>
          <p>
            Turn it on to ask for a code from an authenticator app on your phone each time you sign
            in, as well as your password.
          </p>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() =>
              void attempt(async () => setState({ kind: 'setup', secret: await twoFactor.start() }))
            }
          >
            Turn on
          </button>
        </>
      )}
      {(state.kind === 'on' || state.kind === 'confirm-off') && (
        <>
          <p>Two-step sign-in is on.</p>
          <p>Signing in asks for a code from your authenticator app as well as your password.</p>
        </>
      )}
      {state.kind === 'on' && (
        <button
          type="button"
          className="button button-quiet"
          onClick={() => setState({ kind: 'confirm-off' })}
        >
          Turn off
        </button>
      )}
      {state.kind === 'confirm-off' && (
        <>
          <p>Turn off two-step sign-in? Signing in will ask only for your password.</p>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() =>
              void attempt(async () => {
                await twoFactor.turnOff();
                setState({ kind: 'off' });
              })
            }
          >
            Yes, turn it off
          </button>
          <button type="button" className="link" onClick={() => setState({ kind: 'on' })}>
            Keep it on
          </button>
        </>
      )}
      {alert}
      {back}
    </div>
  );
}
