import { Conflict, signUp as signUpRepo } from '@withinmeans/db';
import { monthOf, today, type SignUpInput } from '@withinmeans/domain';
import type { Context } from './context.js';

/** Always the same, whether or not the email already had an account. */
const CREATED = { status: 'created' } as const;

/** H-01 (owner, Dec 9, 2026): a login unconfirmed this long can be replaced by a new sign-up. */
export const REPLACE_UNCONFIRMED_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * Creates the login. When the email already has one that has gone unconfirmed for more than 24
 * hours (Cognito's code lifetime), that login, its user and any household it was alone in are
 * removed first, so an address someone else claimed but never confirmed can be taken back. A
 * confirmed login, or one in its first 24 hours, is kept: 'exists'.
 */
export async function createLoginReplacingUnconfirmed(
  ctx: Pick<Context, 'db' | 'identityProvider' | 'clock'>,
  email: string,
  password: string,
): Promise<{ sub: string } | 'exists'> {
  const login = await ctx.identityProvider.createLogin(email, password);
  if (login !== 'exists') return login;
  const since = await ctx.identityProvider.unconfirmedSince(email);
  const now = ctx.clock.now().epochMilliseconds;
  if (since === undefined || now - since.getTime() <= REPLACE_UNCONFIRMED_AFTER_MS) return 'exists';
  await signUpRepo.removeUnconfirmed(ctx.db, email);
  await ctx.identityProvider.deleteLogin(email);
  return ctx.identityProvider.createLogin(email, password);
}

export async function signUp(
  ctx: Pick<Context, 'db' | 'identityProvider' | 'clock'>,
  input: SignUpInput,
): Promise<typeof CREATED> {
  const login = await createLoginReplacingUnconfirmed(ctx, input.email, input.password);
  if (login === 'exists') return CREATED;
  try {
    await signUpRepo.createHousehold(ctx.db, {
      mode: input.mode,
      householdName: input.mode === 'partner' ? input.householdName : `${input.name}'s household`,
      userName: input.name,
      email: input.email,
      cognitoSub: login.sub,
      timezone: input.timeZone,
      firstMonth: monthOf(today(ctx.clock, input.timeZone)),
    });
  } catch (err) {
    await ctx.identityProvider.deleteLogin(input.email);
    // Our database already has this email: the same quiet answer as an existing login.
    if (err instanceof Conflict) return CREATED;
    throw err;
  }
  return CREATED;
}
