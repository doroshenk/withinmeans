/**
 * The investment half of the spec §10 data: holdings, November's income, the splits, October's
 * carry-in and the money moves of weeks 1 and 2. Share counts, the brokerage cash, the option
 * trades and what was moved follow design/Accounts.png and design/Income.png; how the dividend
 * totals divide into payments is made up. Week 1 moved $1,139.24, two cents under the artboard:
 * the amounts follow the rounding of spec §5.4.
 */
import {
  BUCKETS,
  SPLIT_PRESETS,
  type BucketAmounts,
  type HoldingPayFrequency,
  type Week,
} from '@withinmeans/domain';
import type { HouseholdContext } from '../context.js';
import type { Database } from '../db.js';
import { brokerage } from '../repos/brokerage.js';
import { dividendPayments } from '../repos/dividendPayments.js';
import { holdings } from '../repos/holdings.js';
import { moneyMoves } from '../repos/moneyMoves.js';
import { optionTrades, type NewOptionTrade } from '../repos/optionTrades.js';
import { inTransaction } from '../repos/shared.js';
import { splitSettings } from '../repos/splitSettings.js';

/** [ticker, pays, millionths of a share, cents a share] */
const HOLDINGS: readonly (readonly [string, HoldingPayFrequency, number, number])[] = [
  ['STRC', 'daily', 160_000_000, 9_840],
  ['QDTE', 'weekly', 320_000_000, 3_120],
  ['XDTE', 'weekly', 150_000_000, 4_110],
  ['YMAX', 'weekly', 210_000_000, 1_385],
  ['BTCI', 'monthly', 144_665_000, 2_452],
  ['CONY', 'monthly', 260_000_000, 780],
  ['EGGY', 'monthly', 149_000_000, 2_095],
  ['JEPQ', 'monthly', 395_000_000, 5_740],
];

const BROKERAGE_CASH_CENTS = 15_445;

const trade = (
  ticker: string,
  kind: NewOptionTrade['kind'],
  strikeCents: number,
  contracts: number,
  openDate: string,
  expiration: string,
  premiumCents: number,
): NewOptionTrade => ({
  ticker,
  kind,
  strikeCents,
  contracts,
  openDate,
  expiration,
  premiumCents,
});

/** $960 of premium: $530 in week 1 and $430 in week 2. */
const EXPIRED_TRADE = trade('SOFI', 'put', 2_500, 4, '2026-11-03', '2026-11-14', 21_200);
const OPEN_TRADES: readonly NewOptionTrade[] = [
  trade('PLTR', 'call', 19_000, 1, '2026-11-06', '2026-11-21', 31_800),
  trade('AMD', 'put', 22_000, 1, '2026-11-10', '2026-11-21', 24_600),
  trade('SOFI', 'put', 2_400, 4, '2026-11-14', '2026-11-28', 18_400),
];

/** [ticker, day of November, cents]. Weekly and daily: $134.34, $132.04 and $12.35 by week. */
const DIVIDENDS: readonly (readonly [string, number, number])[] = [
  ['STRC', 2, 412],
  ['STRC', 3, 408],
  ['STRC', 4, 415],
  ['STRC', 5, 409],
  ['STRC', 6, 411],
  ['QDTE', 5, 6_240],
  ['XDTE', 5, 3_150],
  ['YMAX', 5, 1_989],
  ['STRC', 9, 413],
  ['STRC', 10, 407],
  ['STRC', 11, 414],
  ['STRC', 12, 410],
  ['STRC', 13, 412],
  ['QDTE', 12, 6_112],
  ['XDTE', 12, 3_085],
  ['YMAX', 12, 1_951],
  ['STRC', 16, 410],
  ['STRC', 17, 416],
  ['YMAX', 17, 409],
  // Monthly: $435.25 in week 1 and $239.20 in week 3.
  ['JEPQ', 4, 27_650],
  ['BTCI', 5, 9_875],
  ['EGGY', 6, 6_000],
  ['CONY', 17, 23_920],
];

const amounts = (
  savings: number,
  checking: number,
  reinvest_weekly: number,
  reinvest_monthly: number,
  reinvest_quarterly = 0,
): BucketAmounts => ({ savings, checking, reinvest_weekly, reinvest_monthly, reinvest_quarterly });

const FROM_OCTOBER = amounts(0, 1_240, 1_875, 4_120);

/** The weeks already checked off, when, and what each moved: $358.05 of it to checking. */
const MOVED: readonly { week: Week; at: string; cents: BucketAmounts }[] = [
  { week: 1, at: '2026-11-07T12:00:00Z', cents: amounts(34_256, 23_904, 21_551, 34_213) },
  { week: 2, at: '2026-11-14T12:00:00Z', cents: amounts(17_200, 11_901, 19_009, 8_805) },
];

/** Needs the month `ym` (November 2026) to be open already. */
export async function addInvestments(
  db: Database,
  ctx: HouseholdContext,
  ym: string,
  today: string,
): Promise<void> {
  for (const [ticker, payFrequency, sharesMicro, priceCents] of HOLDINGS) {
    await holdings.add(db, ctx, { ticker, payFrequency, sharesMicro, priceCents, today });
  }

  const expired = await optionTrades.create(db, ctx, EXPIRED_TRADE);
  await optionTrades.expire(db, ctx, expired.id, today);
  for (const open of OPEN_TRADES) await optionTrades.create(db, ctx, open);

  for (const [ticker, day, amountCents] of DIVIDENDS) {
    const date = `${ym}-${String(day).padStart(2, '0')}`;
    await dividendPayments.add(db, ctx, { ticker, date, amountCents, today });
  }

  const balanced = SPLIT_PRESETS.find((preset) => preset.id === 'balanced');
  if (balanced === undefined) throw new Error('There is no Balanced preset');
  await splitSettings.saveFrom(db, ctx, { effectiveYm: '2026-01', splits: balanced.splits });

  // No repository writes a carry-in yet: starting a month will (P4-06).
  await inTransaction(db, (trx) =>
    trx
      .insertInto('carry_ins')
      .values(
        BUCKETS.map((bucket) => ({
          household_id: ctx.householdId,
          ym,
          bucket,
          amount_cents: FROM_OCTOBER[bucket],
        })),
      )
      .execute(),
  );

  for (const { week, at, cents } of MOVED) {
    for (const bucket of BUCKETS) {
      await moneyMoves.checkOff(db, ctx, {
        ym,
        week,
        bucket,
        movedCents: cents[bucket],
        at: new Date(at),
      });
    }
  }

  // Entered after the moves, so that it is the cash as it stands, with them already in it.
  await brokerage.setCash(db, ctx, BROKERAGE_CASH_CENTS, today);
}
