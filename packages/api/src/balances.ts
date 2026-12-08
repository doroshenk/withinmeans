import { TRPCError } from '@trpc/server';
import {
  bankBalances,
  brokerage,
  cardStatements,
  categories,
  creditCards,
  holdings,
  moneyMoves,
  type BankBalance,
} from '@withinmeans/db';
import {
  accountSummary,
  balanceDateError,
  brokerageSummary,
  sumCents,
  type AccountSummary,
  type updateBalanceInput,
  monthOfDate,
} from '@withinmeans/domain';
import type { z } from 'zod';
import { translated } from './errors.js';
import { householdToday } from './householdToday.js';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export type BalanceAccountView = BankBalance;

export interface BalancesPageView {
  today: string;
  accounts: BalanceAccountView[];
  /** For the one-time bill a gap can be logged as. */
  categories: { id: string; name: string }[];
}

export type AccountsSummaryView = AccountSummary & { today: string };

/**
 * Spec §5.8: the bank accounts, their latest balances and what was recorded since. The brokerage's
 * value comes from its holdings and cash instead.
 */
export async function balancesPage(ctx: Ctx): Promise<BalancesPageView> {
  const date = await householdToday(ctx);
  const [list, rows] = await Promise.all([
    bankBalances.read(ctx.db, ctx.household, date),
    categories.list(ctx.db, ctx.household),
  ]);
  return { today: date, accounts: list, categories: rows.map(({ id, name }) => ({ id, name })) };
}

/** Spec §6.5: the tiles at the top of the Accounts page. */
export async function accountsSummary(ctx: Ctx): Promise<AccountsSummaryView> {
  const date = await householdToday(ctx);
  const ym = monthOfDate(date);
  // Card statements keep to calendar months; money moves follow the week's month.
  const cardYm = date.slice(0, 7);
  const [accounts, owned, cash, cards, statements, moves] = await Promise.all([
    bankBalances.read(ctx.db, ctx.household, date),
    holdings.list(ctx.db, ctx.household),
    brokerage.get(ctx.db, ctx.household),
    creditCards.list(ctx.db, ctx.household),
    cardStatements.listForMonths(ctx.db, ctx.household, [cardYm]),
    moneyMoves.list(ctx.db, ctx.household),
  ]);
  const { holdingsCents } = brokerageSummary(
    owned.map((h) => ({
      id: h.id,
      ticker: h.ticker,
      payFrequency: h.pay_frequency,
      sharesMicro: Number(h.shares_micro),
      priceCents: Number(h.price_cents),
      priceUpdatedOn: h.price_updated_on,
    })),
    cash.cashCents,
  );
  return {
    today: date,
    ...accountSummary({
      accounts,
      holdingsCents,
      brokerageCashCents: cash.cashCents,
      savingsMovedCents: sumCents(
        moves
          .filter((m) => m.ym === ym && m.bucket === 'savings')
          .map((m) => Number(m.moved_cents)),
      ),
      cards: cards.map((card) => {
        const found = statements.find((s) => s.card_id === card.id);
        return {
          nickname: card.nickname,
          statement:
            found === undefined
              ? null
              : {
                  statementCents: Number(found.statement_cents),
                  paidCents: found.paid_cents === null ? null : Number(found.paid_cents),
                },
        };
      }),
    }),
  };
}

/** Spec §5.8 "Update balance": the entered balance, and the gap logged if that was chosen. */
export const updateBalance = (ctx: Ctx, input: z.infer<typeof updateBalanceInput>) =>
  translated(async () => {
    const date = await householdToday(ctx);
    const account = (await bankBalances.read(ctx.db, ctx.household, date)).find(
      (a) => a.id === input.accountId,
    );
    if (account === undefined) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Account not found' });
    }
    const problem = balanceDateError(input.date, date, account.balanceDate);
    if (problem !== undefined) throw new TRPCError({ code: 'BAD_REQUEST', message: problem });
    const { accountId, balanceCents, log } = input;
    await bankBalances.update(ctx.db, ctx.household, {
      accountId,
      date: input.date,
      today: date,
      balanceCents,
      ...(log !== undefined && {
        log: {
          gapCents: log.gapCents,
          ...(log.categoryId !== undefined && { categoryId: log.categoryId }),
        },
      }),
    });
  });
