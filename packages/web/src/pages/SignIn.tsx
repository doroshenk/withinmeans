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

export function SignIn({ auth, onSignedIn, onShowSignUp, onForgotPassword }: SignInProps) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      await auth.signIn(
        String(form.get('email')),
        String(form.get('password')),
        form.get('keep') === 'on',
      );
      onSignedIn();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <form onSubmit={(e) => void submit(e)} className="form">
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
