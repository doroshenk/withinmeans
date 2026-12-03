import { dividendPayments, type DividendPayment } from '@withinmeans/db';
import type { DividendItem, logDividendInput, saveDividendWeekInput } from '@withinmeans/domain';
import type { z } from 'zod';
import { translated } from './errors.js';
import { householdToday } from './householdToday.js';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface DividendsView {
  today: string;
  payments: DividendItem[];
}

const view = (row: DividendPayment): DividendItem => ({
  id: row.id,
  ticker: row.ticker,
  date: row.date,
  amountCents: Number(row.amount_cents),
  incomeType: row.income_type,
});

/** Spec §5.3, §6.6: every dividend payment, newest first. The page adds them up. */
export async function dividendsView(ctx: Ctx): Promise<DividendsView> {
  const [date, rows] = await Promise.all([
    householdToday(ctx),
    dividendPayments.list(ctx.db, ctx.household),
  ]);
  return { today: date, payments: rows.map(view) };
}

export const logDividend = (ctx: Ctx, input: z.infer<typeof logDividendInput>) =>
  translated(async () => {
    const row = await dividendPayments.add(ctx.db, ctx.household, {
      ...input,
      today: await householdToday(ctx),
    });
    return { id: row.id };
  });

export const saveDividendWeek = (ctx: Ctx, input: z.infer<typeof saveDividendWeekInput>) =>
  translated(async () => {
    await dividendPayments.saveWeek(ctx.db, ctx.household, {
      ...input,
      today: await householdToday(ctx),
    });
  });

export const removeDividend = (ctx: Ctx, input: { id: string }) =>
  translated(() => dividendPayments.remove(ctx.db, ctx.household, input.id));
