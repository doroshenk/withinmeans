import type { SplitSet } from '@withinmeans/domain';
import type { Selectable } from 'kysely';
import type { HouseholdContext } from '../context.js';
import type { Database, SplitSettingsTable } from '../db.js';

export type SplitSetting = Selectable<SplitSettingsTable>;

export interface NewSplits {
  /** The first month they apply to, 'YYYY-MM'. */
  effectiveYm: string;
  splits: SplitSet;
}

const todo = (): never => {
  throw new Error('not implemented');
};

export const splitSettings = {
  async list(_db: Database, _ctx: HouseholdContext): Promise<SplitSetting[]> {
    return todo();
  },
  async saveFrom(_db: Database, _ctx: HouseholdContext, _input: NewSplits): Promise<void> {
    return todo();
  },
  async saveStarting(_db: Database, _ctx: HouseholdContext, _input: NewSplits): Promise<void> {
    return todo();
  },
};
