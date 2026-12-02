import type { HouseholdContext } from '../context.js';
import type { Database } from '../db.js';

export interface BrokerageCash {
  /** The household's brokerage account; null until cash is first entered. */
  accountId: string | null;
  cashCents: number;
  /** The date of the cash snapshot the figure starts from. */
  snapshotDate: string | null;
}

const todo = (name: string): never => {
  throw new Error(`not implemented: ${name}`);
};

export const brokerage = {
  /** Spec §5.8: the last cash snapshot, less buys and plus sells dated after it. */
  get: (_db: Database, _ctx: HouseholdContext): Promise<BrokerageCash> => todo('brokerage.get'),
  /** Enters the brokerage cash as of `date`, making the brokerage account if there is none. */
  setCash: (
    _db: Database,
    _ctx: HouseholdContext,
    _cashCents: number,
    _date: string,
  ): Promise<{ accountId: string }> => todo('brokerage.setCash'),
};
