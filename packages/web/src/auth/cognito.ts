import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserPool,
  type CognitoUserSession,
  type UserData,
} from 'amazon-cognito-identity-js';
import type { AuthClient, SignInResult } from './types';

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

  /** The password step: done, or (H-09) Cognito now wants a code from the authenticator app. */
  const authenticate = (user: CognitoUser, details: AuthenticationDetails) =>
    new Promise<SignInResult>((resolve, reject) => {
      user.authenticateUser(details, {
        onSuccess: () => resolve('signed-in'),
        onFailure: reject,
        totpRequired: () => resolve('code-needed'),
      });
    });

  /** Calls a Cognito method that answers with a Node-style callback. */
  const settle = <T>(call: (done: (error: Error | undefined, value?: T) => void) => void) =>
    new Promise<T | undefined>((resolve, reject) => {
      call((error, value) => (error ? reject(error) : resolve(value)));
    });

  /**
   * H-09: a sign-in waiting for its authenticator code. Cognito's challenge can be answered only
   * once, so after a wrong code the password step runs again (from these details, kept in memory
   * only until the sign-in ends) before the next try.
   */
  let pending: { user: CognitoUser; details: AuthenticationDetails; stale: boolean } | undefined;

  return {
    async signIn(email, password, keepSignedIn) {
      const pool = keepSignedIn ? persistent : sessionOnly;
      const other = keepSignedIn ? sessionOnly : persistent;
      other.getCurrentUser()?.signOut();
      pending = undefined;
      const user = new CognitoUser({
        Username: email,
        Pool: pool,
        Storage: keepSignedIn ? localStorage : sessionStorage,
      });
      const details = new AuthenticationDetails({ Username: email, Password: password });
      const result = await authenticate(user, details);
      if (result === 'code-needed') pending = { user, details, stale: false };
      return result;
    },

    async confirmSignInCode(code) {
      const waiting = pending;
      if (!waiting) throw new Error('No sign-in is waiting for a code');
      if (waiting.stale) {
        // Signed in by the password alone: two-step sign-in was turned off in the meantime.
        if ((await authenticate(waiting.user, waiting.details)) === 'signed-in') {
          pending = undefined;
          return;
        }
        waiting.stale = false;
      }
      try {
        await new Promise<void>((resolve, reject) => {
          waiting.user.sendMFACode(
            code,
            { onSuccess: () => resolve(), onFailure: reject },
            'SOFTWARE_TOKEN_MFA',
          );
        });
      } catch (error) {
        waiting.stale = true;
        throw error;
      }
      pending = undefined;
    },

    cancelSignInCode() {
      pending = undefined;
    },

    twoFactor: {
      async status() {
        const { user } = await signedIn();
        const data = await settle<UserData>((done) =>
          user.getUserData(done, { bypassCache: true }),
        );
        return data?.UserMFASettingList?.includes('SOFTWARE_TOKEN_MFA') ?? false;
      },

      async start() {
        const { user } = await signedIn();
        return new Promise<string>((resolve, reject) => {
          user.associateSoftwareToken({ associateSecretCode: resolve, onFailure: reject });
        });
      },

      async finish(code) {
        const { user } = await signedIn();
        await new Promise<void>((resolve, reject) => {
          user.verifySoftwareToken(code, 'Authenticator app', {
            onSuccess: () => resolve(),
            onFailure: reject,
          });
        });
        await settle<string>((done) =>
          user.setUserMfaPreference(null, { PreferredMfa: true, Enabled: true }, done),
        );
      },

      async turnOff() {
        const { user } = await signedIn();
        await settle<string>((done) =>
          user.setUserMfaPreference(null, { PreferredMfa: false, Enabled: false }, done),
        );
      },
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
      pending = undefined;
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

    getEmail() {
      return fromSession((session) => {
        const email: unknown = session.getIdToken().payload['email'];
        return typeof email === 'string' ? email : undefined;
      });
    },
  };
}
