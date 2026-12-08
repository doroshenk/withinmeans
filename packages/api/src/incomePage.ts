import { carryIns, months, splitSettingItem, splitSettings } from '@withinmeans/db';
import { BUCKETS, type BucketAmounts, type IncomeData, monthOfDate } from '@withinmeans/domain';
import { dividendsView } from './dividends.js';
import { holdingsPage } from './holdings.js';
import type { MemberContext } from './invitePartner.js';
import { monthMoveItems } from './moneyMoves.js';
import { optionTradesView } from './options.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

/**
 * Spec §6.6: what the Investment income page and the sidebar card work from, for a month (this
 * month when none is given). The page does the adding up, with the domain rules.
 */
export async function incomePage(ctx: Ctx, ym?: string): Promise<IncomeData> {
  const [{ today, trades }, { payments }, { holdings }, settings] = await Promise.all([
    optionTradesView(ctx),
    dividendsView(ctx),
    holdingsPage(ctx),
    splitSettings.list(ctx.db, ctx.household),
  ]);
  const shown = ym ?? monthOfDate(today);
  const [month, carried, moves] = await Promise.all([
    months.get(ctx.db, ctx.household, shown),
    carryIns.list(ctx.db, ctx.household, shown),
    monthMoveItems(ctx, shown),
  ]);
  const carryIn = Object.fromEntries(
    BUCKETS.map((bucket) => [
      bucket,
      Number(carried.find((c) => c.bucket === bucket)?.amount_cents ?? 0),
    ]),
  ) as BucketAmounts;
  return {
    today,
    ym: shown,
    status: month === undefined ? 'not-started' : month.status,
    trades,
    payments,
    holdings,
    settings: settings.map(splitSettingItem),
    carryIn,
    moves,
  };
}
