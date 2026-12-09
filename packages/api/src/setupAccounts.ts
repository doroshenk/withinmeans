import { TRPCError } from '@trpc/server';
import { accounts, households } from '@withinmeans/db';
import {
  earliestSetupBalanceDate,
  setupAccountsError,
  setupBalanceDateError,
  today,
} from '@withinmeans/domain';
import { translated } from './errors.js';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface SetupAccountView {
  id: string;
  name: string;
  type: 'checking' | 'savings' | 'cash' | 'brokerage';
  balanceCents: number | null;
  isPrimaryChecking: boolean;
}

export interface SetupAccountsView {
  accounts: SetupAccountView[];
  cushionCents: number;
}

/** Spec §3 step 2: active accounts with their balance, and the checking cushion. */
export async function listSetupAccounts(ctx: Ctx): Promise<SetupAccountsView> {
  const [rows, household] = await Promise.all([
    accounts.listWithBalance(ctx.db, ctx.household),
    households.getMine(ctx.db, ctx.household),
  ]);
  if (household === undefined) throw new Error('Household not found');
  return {
    // The brokerage account has its own step: it is not a bank account.
    accounts: rows
      .filter((a) => a.type !== 'brokerage')
      .map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        balanceCents: a.balance_cents,
        isPrimaryChecking: a.is_primary_checking,
      })),
    cushionCents: Number(household.cushion_cents),
  };
}

async function myHousehold(ctx: Ctx) {
  const household = await households.getMine(ctx.db, ctx.household);
  if (household === undefined) throw new Error('Household not found');
  return household;
}

/** F-01: the days a setup balance may be dated: the first month's first day through today. */
export async function setupBalanceDates(ctx: Ctx): Promise<{ today: string; earliest: string }> {
  const household = await myHousehold(ctx);
  return {
    today: today(ctx.clock, household.timezone).toString(),
    earliest: earliestSetupBalanceDate(household.first_month),
  };
}

/**
 * Spec §3 step 2: the account and its first BalanceSnapshot, as of today or (F-01) an earlier day
 * of the first month.
 */
export const addSetupAccount = (
  ctx: Ctx,
  input: {
    name: string;
    type: 'checking' | 'savings' | 'cash';
    balanceCents: number;
    asOf?: string | undefined;
  },
) =>
  translated(async () => {
    const household = await myHousehold(ctx);
    const now = today(ctx.clock, household.timezone).toString();
    const { asOf = now, ...account } = input;
    const problem = setupBalanceDateError(asOf, now, household.first_month);
    if (problem !== undefined) throw new TRPCError({ code: 'BAD_REQUEST', message: problem });
    const row = await accounts.createWithBalance(ctx.db, ctx.household, { ...account, date: asOf });
    return { id: row.id };
  });

export const removeSetupAccount = (ctx: Ctx, input: { id: string }) =>
  translated(() => accounts.archive(ctx.db, ctx.household, input.id));

export const saveCushion = (ctx: Ctx, input: { cushionCents: number }) =>
  translated(() => households.setCushion(ctx.db, ctx.household, input.cushionCents));

/** Spec §3 step 2: the step cannot be finished without at least one account. */
export async function requireAccounts(ctx: Ctx): Promise<void> {
  const bankAccounts = (await accounts.list(ctx.db, ctx.household)).filter(
    (a) => a.type !== 'brokerage',
  );
  const message = setupAccountsError(bankAccounts.length);
  if (message !== undefined) throw new TRPCError({ code: 'CONFLICT', message });
}
