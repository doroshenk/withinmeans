import type { Selectable } from 'kysely';
import type { HouseholdContext } from '../context.js';
import type { Database, OptionTradesTable } from '../db.js';

export type OptionTrade = Selectable<OptionTradesTable>;

export interface NewOptionTrade {
  ticker: string;
  kind: OptionTrade['kind'];
  strikeCents: number;
  /** 'YYYY-MM-DD' */
  expiration: string;
  contracts: number;
  /** 'YYYY-MM-DD' */
  openDate: string;
  premiumCents: number;
}

export interface OptionClose {
  /** 'YYYY-MM-DD' */
  date: string;
  costCents: number;
}

/** Buying one trade back and opening the next, on one day. */
export interface OptionRoll extends OptionClose {
  strikeCents: number;
  expiration: string;
  contracts: number;
  premiumCents: number;
}

const todo = (): never => {
  throw new Error('not implemented');
};

export const optionTrades = {
  async list(_db: Database, _ctx: HouseholdContext): Promise<OptionTrade[]> {
    return todo();
  },
  async create(
    _db: Database,
    _ctx: HouseholdContext,
    _input: NewOptionTrade,
  ): Promise<OptionTrade> {
    return todo();
  },
  async expire(_db: Database, _ctx: HouseholdContext, _id: string, _today: string): Promise<void> {
    return todo();
  },
  async close(
    _db: Database,
    _ctx: HouseholdContext,
    _id: string,
    _close: OptionClose,
  ): Promise<void> {
    return todo();
  },
  async roll(
    _db: Database,
    _ctx: HouseholdContext,
    _id: string,
    _roll: OptionRoll,
  ): Promise<OptionTrade> {
    return todo();
  },
  async assign(
    _db: Database,
    _ctx: HouseholdContext,
    _id: string,
    _input: { date: string },
  ): Promise<OptionTrade> {
    return todo();
  },
  async remove(_db: Database, _ctx: HouseholdContext, _id: string): Promise<void> {
    return todo();
  },
};
