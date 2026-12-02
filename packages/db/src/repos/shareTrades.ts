import type { Selectable } from 'kysely';
import type { HouseholdContext } from '../context.js';
import type { Database, ShareTradesTable } from '../db.js';

export type ShareTrade = Selectable<ShareTradesTable>;

export interface NewShareTrade {
  ticker: string;
  side: 'buy' | 'sell';
  /** 'YYYY-MM-DD' */
  date: string;
  sharesMicro: number;
  priceCents: number;
  /** Also makes this the holding's current price, dated `today`. */
  updatePrice?: boolean;
  today: string;
}

const todo = (name: string): never => {
  throw new Error(`not implemented: ${name}`);
};

export const shareTrades = {
  /** Newest first. */
  list: (_db: Database, _ctx: HouseholdContext): Promise<ShareTrade[]> => todo('shareTrades.list'),
  record: (_db: Database, _ctx: HouseholdContext, _input: NewShareTrade): Promise<ShareTrade> =>
    todo('shareTrades.record'),
};
