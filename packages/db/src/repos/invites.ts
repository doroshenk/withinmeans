import { createHash } from 'node:crypto';
import type { Selectable } from 'kysely';
import { assertCanWrite, NotFound, type HouseholdContext } from '../context.js';
import type { Database, InvitesTable } from '../db.js';
import { cleanName, mustHaveChanged, orConflict } from './shared.js';

export type Invite = Selectable<InvitesTable>;
/** What lists show: the secret token is never included (any member, even view-only, can list). */
export type PendingInvite = Omit<Invite, 'token'>;

export interface NewInvite {
  name: string;
  email: string;
  role: 'full' | 'view';
  note: string;
  token: string;
  expiresAt: Date;
}

/**
 * H-11: what an invite stores for its link's token: the SHA-256 hash, never the token itself.
 * The prefix marks it as a hash (a token never contains ':').
 */
export function hashInviteToken(token: string): string {
  return `sha256:${createHash('sha256').update(token, 'utf8').digest('hex')}`;
}

/**
 * The stored values a link's token can match: its hash, and for an invite made before H-11 the
 * token itself. A value with ':' (a stored hash or a retired placeholder) is never a token, so it
 * matches only by its own hash, that is, nothing. H-11b (#203) drops the plain-token match once
 * every invite made before H-11 has expired.
 */
export function storedTokenMatches(token: string): string[] {
  const hash = hashInviteToken(token);
  return token.includes(':') ? [hash] : [hash, token];
}

export const invites = {
  async create(db: Database, ctx: HouseholdContext, input: NewInvite): Promise<Invite> {
    assertCanWrite(ctx);
    const name = cleanName(input.name);
    return orConflict(
      () =>
        db
          .insertInto('invites')
          .values({
            household_id: ctx.householdId,
            name,
            email: input.email.trim(),
            role: input.role,
            note: input.note,
            token: hashInviteToken(input.token),
            expires_at: input.expiresAt,
            accepted_at: null,
            invited_by: ctx.userId,
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      'That invite token is already in use',
    );
  },

  /** Not yet accepted (expired ones included: the UI shows them as expired). */
  async listPending(db: Database, ctx: HouseholdContext): Promise<PendingInvite[]> {
    return db
      .selectFrom('invites')
      .select([
        'id',
        'household_id',
        'name',
        'email',
        'role',
        'note',
        'expires_at',
        'accepted_at',
        'invited_by',
        'created_at',
      ])
      .where('household_id', '=', ctx.householdId)
      .where('accepted_at', 'is', null)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
  },

  async revoke(db: Database, ctx: HouseholdContext, inviteId: string): Promise<void> {
    assertCanWrite(ctx);
    const result = await db
      .deleteFrom('invites')
      .where('id', '=', inviteId)
      .where('household_id', '=', ctx.householdId)
      .executeTakeFirst();
    mustHaveChanged(result.numDeletedRows, 'Invite');
  },

  /**
   * The one lookup without a HouseholdContext: the invitee is not a member yet, so the secret
   * token is the credential (like `identity.findByCognitoSub`).
   */
  async findByToken(db: Database, token: string): Promise<Invite | undefined> {
    return db
      .selectFrom('invites')
      .selectAll()
      .where('token', 'in', storedTokenMatches(token))
      .executeTakeFirst();
  },

  /**
   * Resend: gives a pending invite a new token and expiry. The old token stops working because
   * its hash is no longer stored. An accepted invite cannot be reissued (NotFound).
   */
  async reissue(
    db: Database,
    ctx: HouseholdContext,
    inviteId: string,
    next: { token: string; expiresAt: Date },
  ): Promise<Invite> {
    assertCanWrite(ctx);
    const row = await orConflict(
      () =>
        db
          .updateTable('invites')
          .set({ token: hashInviteToken(next.token), expires_at: next.expiresAt })
          .where('id', '=', inviteId)
          .where('household_id', '=', ctx.householdId)
          .where('accepted_at', 'is', null)
          .returningAll()
          .executeTakeFirst(),
      'That invite token is already in use',
    );
    if (row === undefined) throw new NotFound('Invite not found');
    return row;
  },
};
