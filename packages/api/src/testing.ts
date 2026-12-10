import { fixedClock } from '@withinmeans/domain';
import { Temporal } from 'temporal-polyfill';
import type { TokenVerifier } from './auth.js';
import type { InviteDeps } from './context.js';
import type { InviteEmail, InviteEmailSender } from './emailSender.js';
import type { IdentityProvider } from './identityProvider.js';
import { createLogger, type Logger } from './logger.js';

/** Test helper: accepts tokens of the form `good:<sub>` and rejects everything else. */
export const fakeVerifier: TokenVerifier = {
  async verify(token) {
    if (token.startsWith('good:')) return { sub: token.slice('good:'.length) };
    throw new Error('invalid token');
  },
};

export function captureLogger(): { logger: Logger; lines: string[] } {
  const lines: string[] = [];
  return { logger: createLogger((l) => lines.push(l)), lines };
}

/** Wednesday Nov 18, 2026, noon UTC. */
export const testClock = fixedClock(Temporal.Instant.from('2026-11-18T12:00:00Z'));

export interface FakeIdentityProvider extends IdentityProvider {
  logins: Map<string, { sub: string; password: string }>;
  deleted: string[];
  /** H-01: logins (by email or sub) not confirmed yet; every other one counts as confirmed. */
  unverified: Set<string>;
  /** H-01: when each login was made; the test clock's now when not set. */
  createdAt: Map<string, Date>;
}

/** In-memory login provider: the sub is `sub:<email>`, so `good:sub:<email>` is a valid token. */
export function fakeIdentityProvider(): FakeIdentityProvider {
  const logins = new Map<string, { sub: string; password: string }>();
  const deleted: string[] = [];
  const unverified = new Set<string>();
  const createdAt = new Map<string, Date>();
  return {
    logins,
    deleted,
    unverified,
    createdAt,
    isEmailVerified(sub) {
      const email = [...logins].find(([, login]) => login.sub === sub)?.[0];
      return Promise.resolve(!unverified.has(sub) && !(email && unverified.has(email)));
    },
    unconfirmedSince(email) {
      const login = logins.get(email);
      if (login === undefined || (!unverified.has(email) && !unverified.has(login.sub))) {
        return Promise.resolve(undefined);
      }
      return Promise.resolve(createdAt.get(email) ?? new Date(Date.UTC(2026, 10, 18, 12)));
    },
    async createLogin(email, password) {
      if (logins.has(email)) return 'exists';
      const sub = `sub:${email}`;
      logins.set(email, { sub, password });
      return { sub };
    },
    async deleteLogin(email) {
      deleted.push(email);
      logins.delete(email);
    },
  };
}

export interface FakeEmailSender extends InviteEmailSender {
  sent: InviteEmail[];
  /** Makes the next sends fail, like an SES outage. */
  failWith?: Error;
}

export function fakeEmailSender(): FakeEmailSender {
  const sender: FakeEmailSender = {
    sent: [],
    async sendInvite(email) {
      if (sender.failWith !== undefined) throw sender.failWith;
      sender.sent.push(email);
    },
  };
  return sender;
}

/** Tokens are `token-1`, `token-2`, �; the site is `https://app.test`. */
export function fakeInviteDeps(): InviteDeps & { emailSender: FakeEmailSender } {
  let n = 0;
  return {
    emailSender: fakeEmailSender(),
    newToken: () => `token-${String(++n)}`,
    appUrl: 'https://app.test',
  };
}
