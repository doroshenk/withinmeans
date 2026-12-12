import { useState, type FormEvent } from 'react';
import { authErrorMessage } from '../auth/errors';
import type { AuthClient } from '../auth/types';
import { AuthLayout } from './AuthLayout';
import { EMAIL_MAX_LENGTH, PASSWORD_MAX_LENGTH } from '@withinmeans/domain';

export interface SignInProps {
  auth: AuthClient;
  onSignedIn: () => void;
  onShowSignUp: () => void;
  onForgotPassword: () => void;
}

/** H-09: a code typed with spaces (as apps show it, "123 456") still counts. */
export function cleanCode(raw: FormDataEntryValue | null): string {
  return String(raw ?? '').replace(/\s/g, '');
}

export const EMPTY_CODE = 'Enter the code from your authenticator app.';

/**
 * H-09: words for a failed code. The password was already right, so NotAuthorizedException here
 * means the code step timed out (Cognito allows about 3 minutes); the next try starts a new one.
 */
function codeProblem(error: unknown): string {
  return error instanceof Error && error.name === 'NotAuthorizedException'
    ? "That code has expired or isn't right. Try again."
    : authErrorMessage(error);
}

export function SignIn({ auth, onSignedIn, onShowSignUp, onForgotPassword }: SignInProps) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** H-09: the password was right and the login has two-step sign-in on. */
  const [needsCode, setNeedsCode] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      const result = await auth.signIn(
        String(form.get('email')),
        String(form.get('password')),
        form.get('keep') === 'on',
      );
      if (result === 'code-needed' && auth.confirmSignInCode) setNeedsCode(true);
      else onSignedIn();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = cleanCode(new FormData(event.currentTarget).get('code'));
    if (code === '') {
      setError(EMPTY_CODE);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await auth.confirmSignInCode?.(code);
      onSignedIn();
    } catch (err) {
      setError(codeProblem(err));
    } finally {
      setBusy(false);
    }
  }

  if (needsCode) {
    return (
      <AuthLayout>
        <form key="code" onSubmit={(e) => void submitCode(e)} className="form" noValidate>
          <h1>Enter your sign-in code</h1>
          <p>Open your authenticator app and enter the 6-digit code for Within Means.</p>
          <label>
            Code
            <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button type="submit" className="button" disabled={busy}>
            Verify
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              auth.cancelSignInCode?.();
              setNeedsCode(false);
              setError(undefined);
            }}
          >
            Back to sign in
          </button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form key="password" onSubmit={(e) => void submit(e)} className="form">
        <h1>Welcome back</h1>
        <label>
          Email
          <input
            maxLength={EMAIL_MAX_LENGTH}
            name="email"
            type="email"
            autoComplete="username"
            required
          />
        </label>
        <label>
          Password
          <input
            maxLength={PASSWORD_MAX_LENGTH}
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <label className="check">
          <input name="keep" type="checkbox" />
          Keep me signed in on this device
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button type="button" className="link" onClick={onForgotPassword}>
          Forgot password?
        </button>
        <button type="submit" className="button" disabled={busy}>
          Sign in
        </button>
        <p className="switch">
          New here?{' '}
          <button type="button" className="link" onClick={onShowSignUp}>
            Create an account
          </button>
        </p>
      </form>
    </AuthLayout>
  );
}
