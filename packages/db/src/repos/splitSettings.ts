import { INCOME_TYPES, splitError } from '@withinmeans/domain';
import type { SplitSet, SplitSettingItem } from '@withinmeans/domain';
import type { Selectable, Transaction } from 'kysely';
import { assertCanWrite, Conflict, InvalidInput, type HouseholdContext } from '../context.js';
import type { Database, DB, SplitSettingsTable } from '../db.js';
import { assertMonthNotClosed, assertYm, inTransaction, orConflict } from './shared.js';

export type SplitSetting = Selectable<SplitSettingsTable>;

/** A row as the domain's rules read it. */
export const splitSettingItem = (row: SplitSetting): SplitSettingItem => ({
  effectiveYm: row.effective_ym,
  incomeType: row.income_type,
  split: {
    savings: row.savings_pct,
    checking: row.checking_pct,
    reinvest_weekly: row.reinvest_weekly_pct,
    reinvest_monthly: row.reinvest_monthly_pct,
    reinvest_quarterly: row.reinvest_quarterly_pct ?? 0,
  },
});

export interface NewSplits {
  /** The first month they apply to, 'YYYY-MM'. */
  effectiveYm: string;
  splits: SplitSet;
}

function assertSplits({ effectiveYm, splits }: NewSplits): void {
  assertYm(effectiveYm);
  for (const type of INCOME_TYPES) {
    const problem = splitError(splits[type]);
    if (problem !== undefined) throw new InvalidInput(problem);
  }
}

const insert = (trx: Transaction<DB>, ctx: HouseholdContext, { effectiveYm, splits }: NewSplits) =>
  trx
    .insertInto('split_settings')
    .values(
      INCOME_TYPES.map((type) => ({
        household_id: ctx.householdId,
        effective_ym: effectiveYm,
        income_type: type,
        savings_pct: splits[type].savings,
        checking_pct: splits[type].checking,
        reinvest_weekly_pct: splits[type].reinvest_weekly,
        reinvest_monthly_pct: splits[type].reinvest_monthly,
        reinvest_quarterly_pct: splits[type].reinvest_quarterly,
      })),
    )
    .execute();

const CHANGED_MEANWHILE = 'The splits were just changed. Reload and try again.';

export const splitSettings = {
  /** Oldest month first. */
  async list(db: Database, ctx: HouseholdContext): Promise<SplitSetting[]> {
    return db
      .selectFrom('split_settings')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .orderBy('effective_ym')
      .orderBy('income_type')
      .execute();
  },

  /**
   * Spec §5.2: these splits apply from `effectiveYm` on. Earlier months keep their own; anything
   * saved for that month or a later one is replaced.
   */
  async saveFrom(db: Database, ctx: HouseholdContext, input: NewSplits): Promise<void> {
    assertCanWrite(ctx);
    assertSplits(input);
    await orConflict(
      () =>
        inTransaction(db, async (trx) => {
          await assertMonthNotClosed(trx, ctx, input.effectiveYm);
          // Everything from that month on is replaced, so no later month may be closed either.
          const closed = await trx
            .selectFrom('months')
            .select('ym')
            .where('household_id', '=', ctx.householdId)
            .where('ym', '>', input.effectiveYm)
            .where('status', '=', 'closed')
            .limit(1)
            .executeTakeFirst();
          if (closed !== undefined) throw new Conflict('A later month is closed');
          await trx
            .deleteFrom('split_settings')
            .where('household_id', '=', ctx.householdId)
            .where('effective_ym', '>=', input.effectiveYm)
            .execute();
          await insert(trx, ctx, input);
        }),
      CHANGED_MEANWHILE,
    );
  },

  /** Spec §3 step 8: the household's first splits. Conflict when it already has some. */
  async saveStarting(db: Database, ctx: HouseholdContext, input: NewSplits): Promise<void> {
    assertCanWrite(ctx);
    assertSplits(input);
    await orConflict(
      () =>
        inTransaction(db, async (trx) => {
          const there = await trx
            .selectFrom('split_settings')
            .select('id')
            .where('household_id', '=', ctx.householdId)
            .limit(1)
            .executeTakeFirst();
          if (there !== undefined) throw new Conflict('Your splits are already set.');
          await assertMonthNotClosed(trx, ctx, input.effectiveYm);
          await insert(trx, ctx, input);
        }),
      CHANGED_MEANWHILE,
    );
  },
};
