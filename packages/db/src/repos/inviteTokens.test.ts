import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from '../migrate.js';
import { splitStatements } from '../sqlStatements.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { acceptInvite } from './acceptInvite.js';
import { householdExport } from './householdExport.js';
import { invites } from './invites.js';

let t: TestDb;
let A: Seeded;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
  // Only the invites these tests make.
  await t.db.deleteFrom('invites').execute();
});

const NOW = new Date('2026-11-18T12:00:00Z');
const NEXT_WEEK = new Date('2026-11-25T12:00:00Z');
const LINK = 'Zq3x_link-token-from-the-email-0123456789ab';
const hashOf = (token: string): string =>
  `sha256:${createHash('sha256').update(token, 'utf8').digest('hex')}`;

const invite = (token: string) => ({
  name: 'Pat',
  email: 'pat@example.test',
  role: 'view' as const,
  note: '',
  token,
  expiresAt: NEXT_WEEK,
});

async function storedTokens(): Promise<string[]> {
  const rows = await t.db.selectFrom('invites').select('token').orderBy('created_at').execute();
  return rows.map((r) => r.token);
}

/** An invite written as the code before H-11 wrote it: the link's token as it is. */
async function legacyInvite(
  token: string,
  changes: { expires_at?: Date; accepted_at?: Date } = {},
) {
  return t.db
    .insertInto('invites')
    .values({
      household_id: A.householdId,
      name: 'Pat',
      email: 'pat@example.test',
      role: 'view',
      token,
      expires_at: NEXT_WEEK,
      accepted_at: null,
      invited_by: A.userId,
      ...changes,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
}

describe('H-11: invite tokens are stored hashed', () => {
  it('H-11: a new invite stores only the hash; the emailed link still works', async () => {
    const created = await invites.create(t.db, A.ctx(), invite(LINK));

    expect(await storedTokens()).toEqual([hashOf(LINK)]);
    expect(JSON.stringify(created)).not.toContain(LINK);
    expect((await invites.findByToken(t.db, LINK))?.id).toBe(created.id);
    expect((await acceptInvite.preview(t.db, LINK, NOW))?.inviteeName).toBe('Pat');
    await acceptInvite.accept(t.db, {
      token: LINK,
      userName: 'Pat',
      email: 'pat@example.test',
      cognitoSub: 'sub-pat',
      now: NOW,
    });
  });

  it('H-11: Resend replaces the hash; the old link stops working', async () => {
    const created = await invites.create(t.db, A.ctx(), invite(LINK));
    await invites.reissue(t.db, A.ctx(), created.id, { token: 'new-link', expiresAt: NEXT_WEEK });

    expect(await storedTokens()).toEqual([hashOf('new-link')]);
    expect(await invites.findByToken(t.db, LINK)).toBeUndefined();
    expect(await acceptInvite.preview(t.db, LINK, NOW)).toBeUndefined();
    expect((await invites.findByToken(t.db, 'new-link'))?.id).toBe(created.id);
  });

  it('H-11: the stored hash is not a link: sending it back finds nothing', async () => {
    await invites.create(t.db, A.ctx(), invite(LINK));

    expect(await invites.findByToken(t.db, hashOf(LINK))).toBeUndefined();
    expect(await acceptInvite.preview(t.db, hashOf(LINK), NOW)).toBeUndefined();
    await expect(
      acceptInvite.accept(t.db, {
        token: hashOf(LINK),
        userName: 'Pat',
        email: 'pat@example.test',
        cognitoSub: 'sub-pat',
        now: NOW,
      }),
    ).rejects.toThrow('Invite not found');
  });

  it('H-11: the JSON export never contains a token or its hash', async () => {
    await invites.create(t.db, A.ctx(), invite(LINK));
    const text = JSON.stringify(await householdExport.read(t.db, A.ctx()));

    expect(text).toContain('pat@example.test');
    expect(text).not.toContain(LINK);
    expect(text).not.toContain(hashOf(LINK).slice('sha256:'.length));
  });
});

describe('H-11 migration: retire the tokens of invites that can no longer be used', () => {
  const retire = async () => {
    const text = readFileSync(new URL('0020_retire_invite_tokens.sql', MIGRATIONS_DIR), 'utf8');
    for (const statement of splitStatements(text)) await sql.raw(statement).execute(t.db);
  };
  const DAY_MS = 86_400_000;

  it('H-11: replaces used and expired links; leaves open ones and hashes alone', async () => {
    // The migration compares with the database's own clock.
    const now = Date.now();
    const open = await legacyInvite('open-link', { expires_at: new Date(now + DAY_MS) });
    const expired = await legacyInvite('expired-link', { expires_at: new Date(now - DAY_MS) });
    const used = await legacyInvite('used-link', {
      expires_at: new Date(now + DAY_MS),
      accepted_at: new Date(now - DAY_MS),
    });
    await invites.create(t.db, A.ctx(), { ...invite(LINK), email: 'other@example.test' });

    await retire();
    await retire();

    const rows = await t.db.selectFrom('invites').select(['id', 'token']).execute();
    const tokenOf = (id: string) => rows.find((r) => r.id === id)?.token;
    expect(tokenOf(open.id)).toBe('open-link');
    expect(tokenOf(expired.id)).toBe(`retired:${expired.id}`);
    expect(tokenOf(used.id)).toBe(`retired:${used.id}`);
    expect(rows.map((r) => r.token)).toContain(hashOf(LINK));
    expect(await invites.findByToken(t.db, `retired:${expired.id}`)).toBeUndefined();
  });
});

describe('H-11b: plain invite tokens are retired', () => {
  const retirePlain = async () => {
    const text = readFileSync(
      new URL('0023_retire_plain_invite_tokens.sql', MIGRATIONS_DIR),
      'utf8',
    );
    for (const statement of splitStatements(text)) await sql.raw(statement).execute(t.db);
  };
  const DAY_MS = 86_400_000;

  it('H-11b: after the migration no invite holds a value other than sha256:… or retired:…', async () => {
    const now = Date.now();
    const open = await legacyInvite('open-link', { expires_at: new Date(now + DAY_MS) });
    const expired = await legacyInvite('expired-link', { expires_at: new Date(now - DAY_MS) });
    const used = await legacyInvite('used-link', {
      expires_at: new Date(now + DAY_MS),
      accepted_at: new Date(now - DAY_MS),
    });
    const alreadyRetired = await legacyInvite('placeholder');
    await t.db
      .updateTable('invites')
      .set({ token: `retired:${alreadyRetired.id}` })
      .where('id', '=', alreadyRetired.id)
      .execute();
    const hashed = await invites.create(t.db, A.ctx(), {
      ...invite(LINK),
      email: 'other@example.test',
    });

    await retirePlain();
    await retirePlain();

    const rows = await t.db.selectFrom('invites').select(['id', 'token']).execute();
    for (const row of rows) expect(row.token).toMatch(/^(sha256:|retired:)/);
    const tokenOf = (id: string) => rows.find((r) => r.id === id)?.token;
    expect(tokenOf(open.id)).toBe(`retired:${open.id}`);
    expect(tokenOf(expired.id)).toBe(`retired:${expired.id}`);
    expect(tokenOf(used.id)).toBe(`retired:${used.id}`);
    expect(tokenOf(alreadyRetired.id)).toBe(`retired:${alreadyRetired.id}`);
    expect(tokenOf(hashed.id)).toBe(hashOf(LINK));
    expect((await invites.findByToken(t.db, LINK))?.id).toBe(hashed.id);
  });

  it('H-11b: a plain token stored the old way no longer finds an invite', async () => {
    await legacyInvite('old-link');

    expect(await invites.findByToken(t.db, 'old-link')).toBeUndefined();
    expect(await acceptInvite.preview(t.db, 'old-link', NOW)).toBeUndefined();
    await expect(
      acceptInvite.accept(t.db, {
        token: 'old-link',
        userName: 'Pat',
        email: 'pat@example.test',
        cognitoSub: 'sub-pat',
        now: NOW,
      }),
    ).rejects.toThrow('Invite not found');
  });
});
