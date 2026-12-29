import { households, splitSettingItem, splitSettings } from '@withinmeans/db';
import {
  applyFromYm,
  investmentIncome,
  SPLIT_PRESETS,
  splitsFor,
  startingSplitsYm,
  today,
  type IncomeByType,
  type saveSplitsInput,
  type Split,
  type saveStartingSplitsInput,
  type SplitSettingItem,
  monthOf,
} from '@withinmeans/domain';
import type { z } from 'zod';
import { dividendsView } from './dividends.js';
import { translated } from './errors.js';
import type { MemberContext } from './invitePartner.js';
import { optionTradesView } from './options.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface AllocationView {
  currentYm: string;
  /** The first month the very first splits apply to. */
  startYm: string;
  settings: SplitSettingItem[];
  /** This month's investment income, for the preview. */
  income: IncomeByType;
}

/** The month it is for the household, and the month its first splits would apply from. */
async function householdMonths(ctx: Ctx): Promise<{ currentYm: string; startYm: string }> {
  const household = await households.getMine(ctx.db, ctx.household);
  if (household === undefined) throw new Error('Household not found');
  const currentYm = monthOf(today(ctx.clock, household.timezone));
  return { currentYm, startYm: startingSplitsYm(household.first_month, currentYm) };
}

/** Spec §6.7: the splits, and this month's income to preview them with. */
export async function allocationView(ctx: Ctx): Promise<AllocationView> {
  const [months, rows, { trades }, { payments }] = await Promise.all([
    householdMonths(ctx),
    splitSettings.list(ctx.db, ctx.household),
    optionTradesView(ctx),
    dividendsView(ctx),
  ]);
  return {
    ...months,
    settings: rows.map(splitSettingItem),
    income: investmentIncome(months.currentYm, { trades, dividends: payments }).totals,
  };
}

/** Spec §5.2: "Apply from". The very first splits cover the months tracked so far. */
export const saveSplits = (ctx: Ctx, input: z.infer<typeof saveSplitsInput>) =>
  translated(async () => {
    const [{ currentYm, startYm }, existing] = await Promise.all([
      householdMonths(ctx),
      splitSettings.list(ctx.db, ctx.household),
    ]);
    const effectiveYm = existing.length === 0 ? startYm : applyFromYm(currentYm, input.applyFrom);
    // A page loaded before F-04 sends no quarterly split: the one in force that month is kept.
    // splitsFor always has one for quarterly: the starting split when none was saved.
    const quarterly =
      input.splits.quarterly ??
      (splitsFor(existing.map(splitSettingItem), effectiveYm, 'quarterly') as Split);
    await splitSettings.saveFrom(ctx.db, ctx.household, {
      effectiveYm,
      splits: { ...input.splits, quarterly },
    });
  });

/** Spec §3 step 8: setup's preset becomes the first splits. */
export const saveStartingSplits = (ctx: Ctx, input: z.infer<typeof saveStartingSplitsInput>) =>
  translated(async () => {
    const preset = SPLIT_PRESETS.find((p) => p.id === input.preset);
    if (preset === undefined) throw new Error(`Unknown preset ${input.preset}`);
    const { startYm } = await householdMonths(ctx);
    await splitSettings.saveStarting(ctx.db, ctx.household, {
      effectiveYm: startYm,
      splits: preset.splits,
    });
  });
