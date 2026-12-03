import { optionTrades, type OptionTrade } from '@withinmeans/db';
import {
  recordSharesPrompt,
  type assignOptionTradeInput,
  type closeOptionTradeInput,
  type logOptionTradeInput,
  type OptionTradeItem,
  type rollOptionTradeInput,
  type SharesPrompt,
} from '@withinmeans/domain';
import type { z } from 'zod';
import { translated } from './errors.js';
import { householdToday } from './householdToday.js';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface OptionTradesView {
  today: string;
  trades: OptionTradeItem[];
}

const view = (row: OptionTrade): OptionTradeItem => ({
  id: row.id,
  ticker: row.ticker,
  kind: row.kind,
  strikeCents: Number(row.strike_cents),
  expiration: row.expiration,
  contracts: row.contracts,
  openDate: row.open_date,
  premiumCents: Number(row.premium_cents),
  status: row.status,
  closeDate: row.close_date,
  closeCostCents: row.close_cost_cents === null ? null : Number(row.close_cost_cents),
  rolledFromId: row.rolled_from_id,
});

/** Spec §5.3, §6.6: every options trade, newest first. The page adds them up. */
export async function optionTradesView(ctx: Ctx): Promise<OptionTradesView> {
  const [date, rows] = await Promise.all([
    householdToday(ctx),
    optionTrades.list(ctx.db, ctx.household),
  ]);
  return { today: date, trades: rows.map(view) };
}

export const logOptionTrade = (ctx: Ctx, input: z.infer<typeof logOptionTradeInput>) =>
  translated(async () => {
    const row = await optionTrades.create(ctx.db, ctx.household, input);
    return { id: row.id };
  });

export const expireOptionTrade = (ctx: Ctx, input: { id: string }) =>
  translated(async () => {
    await optionTrades.expire(ctx.db, ctx.household, input.id, await householdToday(ctx));
  });

export const closeOptionTrade = (ctx: Ctx, input: z.infer<typeof closeOptionTradeInput>) =>
  translated(() => {
    const { id, ...close } = input;
    return optionTrades.close(ctx.db, ctx.household, id, close);
  });

export const rollOptionTrade = (ctx: Ctx, input: z.infer<typeof rollOptionTradeInput>) =>
  translated(async () => {
    const { id, ...roll } = input;
    const next = await optionTrades.roll(ctx.db, ctx.household, id, roll);
    return { id: next.id };
  });

/** Spec §5.3: holdings are not touched; the answer says which share trade to record. */
export const assignOptionTrade = (
  ctx: Ctx,
  input: z.infer<typeof assignOptionTradeInput>,
): Promise<{ prompt: SharesPrompt | null }> =>
  translated(async () => {
    const row = await optionTrades.assign(ctx.db, ctx.household, input.id, { date: input.date });
    return { prompt: recordSharesPrompt(view(row)) };
  });

export const removeOptionTrade = (ctx: Ctx, input: { id: string }) =>
  translated(() => optionTrades.remove(ctx.db, ctx.household, input.id));
