import { TRPCError } from '@trpc/server';
import { accounts, balanceSnapshots, households } from '@withinmeans/db';
import {
  balanceDateError,
  today,
  type SetupAccountType,
  type updateBalanceInput,
} from '@withinmeans/domain';
import type { z } from 'zod';
import { translated } from './errors.js';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface BalanceAccountView {
  id: string;
  name: string;
  type: SetupAccountType;
  balanceCents: number | null;
  /** "YYYY-MM-DD"; null until a balance is entered. */
  balanceDate: string | null;
}

export interface BalancesPageView {
  today: string;
  accounts: BalanceAccountView[];
}

/** The household's "today": the calendar date in its own time zone. */
async function householdToday(ctx: Ctx): Promise<string> {
  const household = await households.getMine(ctx.db, ctx.household);
  if (household === undefined) throw new Error('Household not found');
  return today(ctx.clock, household.timezone).toString();
}

/** The active bank accounts. The brokerage's value comes from its holdings and cash instead. */
async function bankAccounts(ctx: Ctx): Promise<BalanceAccountView[]> {
  const rows = await accounts.listWithBalance(ctx.db, ctx.household);
  return rows.flatMap((a) =>
    a.type === 'brokerage'
      ? []
      : [
          {
            id: a.id,
            name: a.name,
            type: a.type,
            balanceCents: a.balance_cents,
            balanceDate: a.balance_date,
          },
        ],
  );
}

/** Spec §5.8: the bank accounts and their latest balances. */
export async function balancesPage(ctx: Ctx): Promise<BalancesPageView> {
  const [date, list] = await Promise.all([householdToday(ctx), bankAccounts(ctx)]);
  return { today: date, accounts: list };
}

/**
 * Spec §5.8 "Update balance": the entered balance becomes the latest snapshot. P4-03 adds the
 * comparison with the expected balance.
 */
export const updateBalance = (ctx: Ctx, input: z.infer<typeof updateBalanceInput>) =>
  translated(async () => {
    const account = (await bankAccounts(ctx)).find((a) => a.id === input.accountId);
    if (account === undefined) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Account not found' });
    }
    const problem = balanceDateError(input.date, await householdToday(ctx), account.balanceDate);
    if (problem !== undefined) throw new TRPCError({ code: 'BAD_REQUEST', message: problem });
    await balanceSnapshots.add(ctx.db, ctx.household, { ...input, note: '' });
  });
