import { beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in for amazon-cognito-identity-js: records what the app asks Cognito to do.
const state = vi.hoisted(() => ({
  users: [] as { username: string; storage: Storage }[],
  authResult: 'success' as 'success' | Error,
  currentUser: new Map<Storage, unknown>(),
  signedOut: [] as Storage[],
  resetResult: 'success' as 'success' | Error,
  resetCalls: [] as unknown[][],
  session: { valid: true, token: 'access-token' } as
    { valid: boolean; token: string } | Error | null,
  /** H-09: the login has two-step sign-in on, so Cognito asks for an authenticator code. */
  totpOn: false,
  /** H-09: what reached Cognito during sign-in, in order. */
  signInCalls: [] as unknown[][],
  /** H-09: answers to the codes sent, in order; 'ok' when the queue is empty. */
  codeResults: [] as ('ok' | Error)[],
}));

vi.mock('amazon-cognito-identity-js', () => {
  class AuthenticationDetails {
    constructor(public data: unknown) {}
  }
  class CognitoUserPool {
    constructor(public data: { Storage: Storage }) {}
    getCurrentUser() {
      return (state.currentUser.get(this.data.Storage) as object | undefined) ?? null;
    }
  }
  class CognitoUser {
    constructor(public data: { Username: string; Storage: Storage }) {
      state.users.push({ username: data.Username, storage: data.Storage });
    }
    authenticateUser(
      _details: unknown,
      callbacks: {
        onSuccess: () => void;
        onFailure: (e: Error) => void;
        totpRequired?: (name: string, parameters: unknown) => void;
      },
    ) {
      state.signInCalls.push(['password', this.data.Username]);
      if (state.authResult !== 'success') callbacks.onFailure(state.authResult);
      else if (state.totpOn && callbacks.totpRequired)
        callbacks.totpRequired('SOFTWARE_TOKEN_MFA', {});
      else callbacks.onSuccess();
    }
    sendMFACode(
      code: string,
      callbacks: { onSuccess: () => void; onFailure: (e: Error) => void },
      type?: string,
    ) {
      state.signInCalls.push(['code', code, type, this.data.Storage]);
      const result = state.codeResults.shift() ?? 'ok';
      if (result === 'ok') callbacks.onSuccess();
      else callbacks.onFailure(result);
    }
    forgotPassword(callbacks: { onSuccess: () => void; onFailure: (e: Error) => void }) {
      state.resetCalls.push(['forgot', this.data.Username]);
      if (state.resetResult === 'success') callbacks.onSuccess();
      else callbacks.onFailure(state.resetResult);
    }
    confirmPassword(
      code: string,
      password: string,
      callbacks: { onSuccess: () => void; onFailure: (e: Error) => void },
    ) {
      state.resetCalls.push(['confirm', this.data.Username, code, password]);
      if (state.resetResult === 'success') callbacks.onSuccess();
      else callbacks.onFailure(state.resetResult);
    }
  }
  return { AuthenticationDetails, CognitoUser, CognitoUserPool };
});

import { createCognitoAuth } from './cognito';

function fakeCurrentUser(storage: Storage) {
  const user = {
    signOut: () => state.signedOut.push(storage),
    getSession: (cb: (e: Error | null, s: unknown) => void) => {
      const s = state.session;
      if (s instanceof Error) cb(s, null);
      else if (s === null) cb(null, null);
      else
        cb(null, {
          isValid: () => s.valid,
          getAccessToken: () => ({ getJwtToken: () => s.token }),
        });
    },
  };
  state.currentUser.set(storage, user);
}

beforeEach(() => {
  state.users = [];
  state.authResult = 'success';
  state.currentUser = new Map();
  state.signedOut = [];
  state.resetResult = 'success';
  state.resetCalls = [];
  state.session = { valid: true, token: 'access-token' };
  state.totpOn = false;
  state.signInCalls = [];
  state.codeResults = [];
});

const auth = () => createCognitoAuth({ userPoolId: 'pool', clientId: 'client' });

describe('createCognitoAuth', () => {
  it('keeps tokens in localStorage when "keep me signed in" is on', async () => {
    await auth().signIn('sam@example.com', 'pw', true);

    expect(state.users[0]).toEqual({ username: 'sam@example.com', storage: localStorage });
  });

  it('keeps tokens in sessionStorage otherwise', async () => {
    await auth().signIn('sam@example.com', 'pw', false);

    expect(state.users[0]?.storage).toBe(sessionStorage);
  });

  it('signs out of the other storage first so only one session exists', async () => {
    fakeCurrentUser(sessionStorage);

    await auth().signIn('sam@example.com', 'pw', true);

    expect(state.signedOut).toEqual([sessionStorage]);
  });

  it('rejects with the Cognito error when sign-in fails', async () => {
    state.authResult = Object.assign(new Error('bad'), { name: 'NotAuthorizedException' });

    await expect(auth().signIn('a@b.c', 'pw', false)).rejects.toMatchObject({
      name: 'NotAuthorizedException',
    });
  });

  it('signs out of both storages', () => {
    fakeCurrentUser(localStorage);
    fakeCurrentUser(sessionStorage);

    auth().signOut();

    expect(state.signedOut).toEqual([localStorage, sessionStorage]);
  });

  it('returns the access token of a valid saved session', async () => {
    fakeCurrentUser(localStorage);

    expect(await auth().getAccessToken()).toBe('access-token');
  });

  it('finds a session-only user too', async () => {
    fakeCurrentUser(sessionStorage);

    expect(await auth().getAccessToken()).toBe('access-token');
  });

  it('returns undefined with no saved user', async () => {
    expect(await auth().getAccessToken()).toBeUndefined();
  });

  it.each([
    ['an expired session', { valid: false, token: 'x' }],
    ['a session error', new Error('refresh failed')],
    ['no session', null],
  ])('returns undefined for %s', async (_name, session) => {
    state.session = session;
    fakeCurrentUser(localStorage);

    expect(await auth().getAccessToken()).toBeUndefined();
  });

  it('P1-05: forgotPassword asks Cognito to email a code', async () => {
    await auth().forgotPassword('sam@example.com');

    expect(state.resetCalls).toEqual([['forgot', 'sam@example.com']]);
  });

  it('P1-05: resetPassword confirms with the code and new password', async () => {
    await auth().resetPassword('sam@example.com', '123456', 'abcd1234');

    expect(state.resetCalls).toEqual([['confirm', 'sam@example.com', '123456', 'abcd1234']]);
  });

  it('P1-05: reset failures reject with the Cognito error', async () => {
    state.resetResult = Object.assign(new Error('bad'), { name: 'CodeMismatchException' });

    await expect(auth().forgotPassword('a@b.c')).rejects.toMatchObject({
      name: 'CodeMismatchException',
    });
    await expect(auth().resetPassword('a@b.c', '1', 'pw')).rejects.toMatchObject({
      name: 'CodeMismatchException',
    });
  });
});

describe('P2-15: the email of the saved session', () => {
  const saved = (payload: Record<string, unknown> | Error, valid = true) =>
    state.currentUser.set(localStorage, {
      getSession: (cb: (e: Error | null, s: unknown) => void) => {
        if (payload instanceof Error) cb(payload, null);
        else cb(null, { isValid: () => valid, getIdToken: () => ({ payload }) });
      },
    });

  it('reads it from the ID token', async () => {
    saved({ email: 'sam@example.test' });

    expect(await auth().getEmail?.()).toBe('sam@example.test');
  });

  it.each([
    ['no saved user', undefined],
    ['a token without one', {}],
    ['a session error', new Error('refresh failed')],
  ])('is undefined with %s', async (_name, payload) => {
    if (payload !== undefined) saved(payload);

    expect(auth().getEmail).toBeTypeOf('function');
    expect(await auth().getEmail?.()).toBeUndefined();
  });

  it('is undefined for an expired session', async () => {
    saved({ email: 'sam@example.test' }, false);

    expect(auth().getEmail).toBeTypeOf('function');
    expect(await auth().getEmail?.()).toBeUndefined();
  });
});

describe('H-01: confirming the email of the saved session', () => {
  type Callbacks = { onSuccess: () => void; onFailure: (e: Error) => void };
  const calls: unknown[][] = [];
  let outcome: 'ok' | Error = 'ok';
  const answer = (cb: Callbacks) => (outcome === 'ok' ? cb.onSuccess() : cb.onFailure(outcome));

  const saved = (payload: Record<string, unknown>) =>
    state.currentUser.set(localStorage, {
      getSession: (cb: (e: Error | null, s: unknown) => void) =>
        cb(null, {
          isValid: () => true,
          getIdToken: () => ({ payload }),
          getRefreshToken: () => 'refresh-token',
        }),
      getAttributeVerificationCode: (name: string, cb: Callbacks) => {
        calls.push(['send', name]);
        answer(cb);
      },
      verifyAttribute: (name: string, code: string, cb: Callbacks) => {
        calls.push(['verify', name, code]);
        answer(cb);
      },
      refreshSession: (token: unknown, cb: (e: Error | null) => void) => {
        calls.push(['refresh', token]);
        cb(null);
      },
    });

  beforeEach(() => {
    calls.length = 0;
    outcome = 'ok';
  });

  it.each([
    [true, true],
    ['true', true],
    [false, false],
    [undefined, false],
  ])('reads email_verified %s from the ID token as %s', async (claim, verified) => {
    saved(claim === undefined ? {} : { email_verified: claim });

    expect(await auth().isEmailVerified?.()).toBe(verified);
  });

  it('asks Cognito to email a code for the email', async () => {
    saved({ email_verified: false });

    await auth().sendEmailCode?.();

    expect(calls).toEqual([['send', 'email']]);
  });

  it('confirms the code, then refreshes the session so the new tokens say so', async () => {
    saved({ email_verified: false });

    await auth().confirmEmail?.('123456');

    expect(calls).toEqual([
      ['verify', 'email', '123456'],
      ['refresh', 'refresh-token'],
    ]);
  });

  it('rejects with the Cognito error for a wrong code', async () => {
    saved({ email_verified: false });
    outcome = Object.assign(new Error('bad'), { name: 'CodeMismatchException' });

    await expect(auth().confirmEmail?.('000000')).rejects.toMatchObject({
      name: 'CodeMismatchException',
    });
  });
});

describe('H-09: signing in with an authenticator code', () => {
  const wrongCode = () => Object.assign(new Error('bad'), { name: 'CodeMismatchException' });

  it('a member without two-step sign-in signs in as before', async () => {
    expect(await auth().signIn('sam@example.com', 'pw', true)).toBe('signed-in');
    expect(state.signInCalls).toEqual([['password', 'sam@example.com']]);
  });

  it('says a code is needed when the login has it on, and sends nothing yet', async () => {
    state.totpOn = true;

    expect(await auth().signIn('sam@example.com', 'pw', true)).toBe('code-needed');
    expect(state.signInCalls).toEqual([['password', 'sam@example.com']]);
  });

  it('sends the code as an authenticator-app code, keeping the chosen storage', async () => {
    state.totpOn = true;
    const client = auth();
    await client.signIn('sam@example.com', 'pw', false);

    await client.confirmSignInCode?.('123456');

    expect(state.signInCalls).toEqual([
      ['password', 'sam@example.com'],
      ['code', '123456', 'SOFTWARE_TOKEN_MFA', sessionStorage],
    ]);
  });

  it('refuses a wrong code, then signs in again before the next try (a challenge is used once)', async () => {
    state.totpOn = true;
    state.codeResults = [wrongCode()];
    const client = auth();
    await client.signIn('sam@example.com', 'pw', true);

    await expect(client.confirmSignInCode?.('000000')).rejects.toMatchObject({
      name: 'CodeMismatchException',
    });
    await client.confirmSignInCode?.('123456');

    expect(state.signInCalls).toEqual([
      ['password', 'sam@example.com'],
      ['code', '000000', 'SOFTWARE_TOKEN_MFA', localStorage],
      ['password', 'sam@example.com'],
      ['code', '123456', 'SOFTWARE_TOKEN_MFA', localStorage],
    ]);
  });

  it('rejects a code when no sign-in is waiting for one', async () => {
    await expect(auth().confirmSignInCode?.('123456')).rejects.toThrow();
    expect(state.signInCalls).toEqual([]);
  });

  it('cancelling forgets the waiting sign-in (and its password)', async () => {
    state.totpOn = true;
    const client = auth();
    await client.signIn('sam@example.com', 'pw', true);

    client.cancelSignInCode?.();

    await expect(client.confirmSignInCode?.('123456')).rejects.toThrow();
    expect(state.signInCalls).toEqual([['password', 'sam@example.com']]);
  });

  it('if two-step sign-in was turned off between tries, signing in again finishes it', async () => {
    state.totpOn = true;
    state.codeResults = [wrongCode()];
    const client = auth();
    await client.signIn('sam@example.com', 'pw', true);
    await expect(client.confirmSignInCode?.('000000')).rejects.toThrow();
    state.totpOn = false;

    await client.confirmSignInCode?.('123456');

    expect(state.signInCalls).toEqual([
      ['password', 'sam@example.com'],
      ['code', '000000', 'SOFTWARE_TOKEN_MFA', localStorage],
      ['password', 'sam@example.com'],
    ]);
    await expect(client.confirmSignInCode?.('123456')).rejects.toThrow();
  });

  it('a finished sign-in leaves nothing waiting for a code', async () => {
    state.totpOn = true;
    const client = auth();
    await client.signIn('sam@example.com', 'pw', true);
    await client.confirmSignInCode?.('123456');

    await expect(client.confirmSignInCode?.('123456')).rejects.toThrow();
  });
});

describe('H-09: turning two-step sign-in on and off', () => {
  type Callbacks = { onSuccess: () => void; onFailure: (e: Error) => void };
  const calls: unknown[][] = [];
  let verifyOutcome: 'ok' | Error = 'ok';
  let settings: string[] | undefined;

  beforeEach(() => {
    calls.length = 0;
    verifyOutcome = 'ok';
    settings = undefined;
    state.currentUser.set(localStorage, {
      getSession: (cb: (e: Error | null, s: unknown) => void) => cb(null, { isValid: () => true }),
      getUserData: (cb: (e: Error | null, d: unknown) => void, params: unknown) => {
        calls.push(['read', params]);
        cb(null, settings === undefined ? {} : { UserMFASettingList: settings });
      },
      associateSoftwareToken: (cb: { associateSecretCode: (secret: string) => void }) => {
        calls.push(['associate']);
        cb.associateSecretCode('SECRETKEY234');
      },
      verifySoftwareToken: (code: string, name: string, cb: Callbacks) => {
        calls.push(['verify', code, name]);
        if (verifyOutcome === 'ok') cb.onSuccess();
        else cb.onFailure(verifyOutcome);
      },
      setUserMfaPreference: (
        sms: unknown,
        totp: unknown,
        cb: (e: Error | null, r?: string) => void,
      ) => {
        calls.push(['prefer', sms, totp]);
        cb(null, 'SUCCESS');
      },
    });
  });

  it.each([
    [['SOFTWARE_TOKEN_MFA'], true],
    [[], false],
    [undefined, false],
  ])('reads %j from Cognito (not a cached copy) as on: %s', async (list, on) => {
    settings = list;

    expect(await auth().twoFactor?.status()).toBe(on);
    expect(calls).toEqual([['read', { bypassCache: true }]]);
  });

  it('starting gives the secret for the authenticator app', async () => {
    expect(await auth().twoFactor?.start()).toBe('SECRETKEY234');
  });

  it('finishing checks the code, then makes the app the preferred second step', async () => {
    await auth().twoFactor?.finish('123456');

    expect(calls).toEqual([
      ['verify', '123456', 'Authenticator app'],
      ['prefer', null, { Enabled: true, PreferredMfa: true }],
    ]);
  });

  it('a wrong code turns nothing on', async () => {
    verifyOutcome = Object.assign(new Error('bad'), { name: 'EnableSoftwareTokenMFAException' });

    await expect(auth().twoFactor?.finish('000000')).rejects.toMatchObject({
      name: 'EnableSoftwareTokenMFAException',
    });
    expect(calls).toEqual([['verify', '000000', 'Authenticator app']]);
  });

  it('turning it off clears the preference', async () => {
    await auth().twoFactor?.turnOff();

    expect(calls).toEqual([['prefer', null, { Enabled: false, PreferredMfa: false }]]);
  });
});
