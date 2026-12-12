import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserPool,
  type CognitoUserSession,
} from 'amazon-cognito-identity-js';
import type { AuthClient } from './types';

export interface CognitoConfig {
  userPoolId: string;
  clientId: string;
}

/**
 * The real AuthClient: Cognito SRP sign-in (the password never travels). "Keep me signed in"
 * stores the tokens in localStorage (the 30-day refresh token survives closing the browser);
 * otherwise they go in sessionStorage and end with the tab.
 */
export function createCognitoAuth(config: CognitoConfig): AuthClient {
  const poolFor = (storage: Storage) =>
    new CognitoUserPool({
      UserPoolId: config.userPoolId,
      ClientId: config.clientId,
      Storage: storage,
    });
  const persistent = poolFor(localStorage);
  const sessionOnly = poolFor(sessionStorage);

  /** Reads from the saved session; undefined when there is none that is still valid. */
  const fromSession = <T>(read: (session: CognitoUserSession) => T): Promise<T | undefined> => {
    const user = persistent.getCurrentUser() ?? sessionOnly.getCurrentUser();
    if (!user) return Promise.resolve(undefined);
    return new Promise((resolve) => {
      user.getSession((error: Error | null, session: CognitoUserSession | null) => {
        resolve(error || !session?.isValid() ? undefined : read(session));
      });
    });
  };

  /** The signed-in user with a valid session; rejects when there is none. */
  const signedIn = (): Promise<{ user: CognitoUser; session: CognitoUserSession }> => {
    const user = persistent.getCurrentUser() ?? sessionOnly.getCurrentUser();
    if (!user) return Promise.reject(new Error('Not signed in'));
    return new Promise((resolve, reject) => {
      user.getSession((error: Error | null, session: CognitoUserSession | null) => {
        if (error || !session?.isValid()) reject(error ?? new Error('Not signed in'));
        else resolve({ user, session });
      });
    });
  };

  return {
    signIn(email, password, keepSignedIn) {
      const pool = keepSignedIn ? persistent : sessionOnly;
      const other = keepSignedIn ? sessionOnly : persistent;
      other.getCurrentUser()?.signOut();
      const user = new CognitoUser({
        Username: email,
        Pool: pool,
        Storage: keepSignedIn ? localStorage : sessionStorage,
      });
      return new Promise<void>((resolve, reject) => {
        user.authenticateUser(new AuthenticationDetails({ Username: email, Password: password }), {
          onSuccess: () => resolve(),
          onFailure: reject,
        });
      });
    },

    forgotPassword(email) {
      const user = new CognitoUser({ Username: email, Pool: persistent, Storage: localStorage });
      return new Promise<void>((resolve, reject) => {
        user.forgotPassword({ onSuccess: () => resolve(), onFailure: reject });
      });
    },

    resetPassword(email, code, newPassword) {
      const user = new CognitoUser({ Username: email, Pool: persistent, Storage: localStorage });
      return new Promise<void>((resolve, reject) => {
        user.confirmPassword(code, newPassword, { onSuccess: () => resolve(), onFailure: reject });
      });
    },

    signOut() {
      persistent.getCurrentUser()?.signOut();
      sessionOnly.getCurrentUser()?.signOut();
    },

    getAccessToken() {
      return fromSession((session) => session.getAccessToken().getJwtToken());
    },

    async isEmailVerified() {
      const claim = await fromSession((session) => session.getIdToken().payload['email_verified']);
      return claim === true || claim === 'true';
    },

    async sendEmailCode() {
      const { user } = await signedIn();
      await new Promise<void>((resolve, reject) => {
        user.getAttributeVerificationCode('email', {
          onSuccess: () => resolve(),
          onFailure: reject,
          inputVerificationCode: () => resolve(),
        });
      });
    },

    async confirmEmail(code) {
      const { user, session } = await signedIn();
      await new Promise<void>((resolve, reject) => {
        user.verifyAttribute('email', code, { onSuccess: () => resolve(), onFailure: reject });
      });
      // New tokens, so the ID token says the email is verified.
      await new Promise<void>((resolve, reject) => {
        user.refreshSession(session.getRefreshToken(), (error: Error | null) =>
          error ? reject(error) : resolve(),
        );
      });
    },

    confirmSignInCode() {
      return Promise.reject(new Error('not implemented'));
    },

    twoFactor: {
      status: () => Promise.reject(new Error('not implemented')),
      start: () => Promise.reject(new Error('not implemented')),
      finish: () => Promise.reject(new Error('not implemented')),
      turnOff: () => Promise.reject(new Error('not implemented')),
    },

    getEmail() {
      return fromSession((session) => {
        const email: unknown = session.getIdToken().payload['email'];
        return typeof email === 'string' ? email : undefined;
      });
    },
  };
}
