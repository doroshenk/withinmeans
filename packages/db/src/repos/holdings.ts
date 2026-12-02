import type { Selectable } from 'kysely';
import type { HouseholdContext } from '../context.js';
import type { Database, HoldingsTable } from '../db.js';

export type Holding = Selectable<HoldingsTable>;

export interface NewHolding {
  ticker: string;
  payFrequency: Holding['pay_frequency'];
  sharesMicro: number;
  priceCents: number;
  /** 'YYYY-MM-DD': the date a price entered now is dated. */
  today: string;
}

export interface HoldingChange {
  sharesMicro?: number;
  priceCents?: number;
}

const todo = (name: string): never => {
  throw new Error(`not implemented: ${name}`);
};

export const holdings = {
  list: (_db: Database, _ctx: HouseholdContext): Promise<Holding[]> => todo('holdings.list'),
  add: (_db: Database, _ctx: HouseholdContext, _input: NewHolding): Promise<Holding> =>
    todo('holdings.add'),
  update: (
    _db: Database,
    _ctx: HouseholdContext,
    _id: string,
    _change: HoldingChange,
    _today: string,
  ): Promise<void> => todo('holdings.update'),
  remove: (_db: Database, _ctx: HouseholdContext, _id: string): Promise<void> =>
    todo('holdings.remove'),
};
