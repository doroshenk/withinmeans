import type { Bucket, ReinvestBucket, Week } from '@withinmeans/domain';
import type { Selectable } from 'kysely';
import type { HouseholdContext } from '../context.js';
import type { Database, MoneyMovesTable } from '../db.js';

export type MoneyMove = Selectable<MoneyMovesTable>;

export interface MoveKey {
  /** 'YYYY-MM' */
  ym: string;
  week: Week;
  bucket: Bucket;
}

export interface CheckOff extends MoveKey {
  /** Less than what is available; everything available when left out. */
  movedCents?: number;
  /** When it was checked off. */
  at: Date;
}

export interface SuggestionMove extends MoveKey {
  bucket: ReinvestBucket;
  at: Date;
}

export const moneyMoves = {
  async list(_db: Database, _ctx: HouseholdContext): Promise<MoneyMove[]> {
    throw new Error('not implemented');
  },

  async checkOff(_db: Database, _ctx: HouseholdContext, _input: CheckOff): Promise<MoneyMove> {
    throw new Error('not implemented');
  },

  async applySuggestion(
    _db: Database,
    _ctx: HouseholdContext,
    _input: SuggestionMove,
  ): Promise<MoneyMove> {
    throw new Error('not implemented');
  },

  async uncheck(_db: Database, _ctx: HouseholdContext, _key: MoveKey): Promise<void> {
    throw new Error('not implemented');
  },
};
