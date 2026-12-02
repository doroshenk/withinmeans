import { brokerage, holdings, households, shareTrades } from '@withinmeans/db';
import {
  today,
  type addHoldingInput,
  type HoldingPayFrequency,
  type recordShareTradeInput,
  type updateHoldingInput,
} from '@withinmeans/domain';
import type { z } from 'zod';
import { translated } from './errors.js';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface HoldingView {
  id: string;
  ticker: string;
  payFrequency: HoldingPayFrequency;
  /** Millionths of a share. */
  sharesMicro: number;
  priceCents: number;
  priceUpdatedOn: string | null;
}

export interface HoldingsPageView {
  today: string;
  holdings: HoldingView[];
  cashCents: number;
}

/** The household's "today": the calendar date in its own time zone. */
async function householdToday(ctx: Ctx): Promise<string> {
  const household = await households.getMine(ctx.db, ctx.household);
  if (household === undefined) throw new Error('Household not found');
  return today(ctx.clock, household.timezone).toString();
}

/** Spec §5.8, §6.5: the holdings and the brokerage cash. The page adds them up. */
export async function holdingsPage(ctx: Ctx): Promise<HoldingsPageView> {
  const [date, rows, cash] = await Promise.all([
    householdToday(ctx),
    holdings.list(ctx.db, ctx.household),
    brokerage.get(ctx.db, ctx.household),
  ]);
  return {
    today: date,
    holdings: rows.map((h) => ({
      id: h.id,
      ticker: h.ticker,
      payFrequency: h.pay_frequency,
      sharesMicro: Number(h.shares_micro),
      priceCents: Number(h.price_cents),
      priceUpdatedOn: h.price_updated_on,
    })),
    cashCents: cash.cashCents,
  };
}

export const addHolding = (ctx: Ctx, input: z.infer<typeof addHoldingInput>) =>
  translated(async () => {
    const row = await holdings.add(ctx.db, ctx.household, {
      ...input,
      today: await householdToday(ctx),
    });
    return { id: row.id };
  });

export const updateHolding = (ctx: Ctx, input: z.infer<typeof updateHoldingInput>) =>
  translated(async () => {
    const { id, sharesMicro, priceCents } = input;
    await holdings.update(
      ctx.db,
      ctx.household,
      id,
      {
        ...(sharesMicro !== undefined && { sharesMicro }),
        ...(priceCents !== undefined && { priceCents }),
      },
      await householdToday(ctx),
    );
  });

export const removeHolding = (ctx: Ctx, input: { id: string }) =>
  translated(() => holdings.remove(ctx.db, ctx.household, input.id));

export const recordShareTrade = (ctx: Ctx, input: z.infer<typeof recordShareTradeInput>) =>
  translated(async () => {
    const { updatePrice, ...trade } = input;
    await shareTrades.record(ctx.db, ctx.household, {
      ...trade,
      ...(updatePrice !== undefined && { updatePrice }),
      today: await householdToday(ctx),
    });
  });

/** Spec §3 step 7: the brokerage cash as of today. */
export const saveBrokerageCash = (ctx: Ctx, input: { cashCents: number }) =>
  translated(async () => {
    await brokerage.setCash(ctx.db, ctx.household, input.cashCents, await householdToday(ctx));
  });
