import type { Selectable } from 'kysely';
import type { HouseholdContext } from '../context.js';
import type { Database, DividendPaymentsTable } from '../db.js';

export type DividendPayment = Selectable<DividendPaymentsTable>;

export interface NewDividend {
  ticker: string;
  /** 'YYYY-MM-DD' */
  date: string;
  amountCents: number;
  /** The household's today: money that has not arrived is not logged. */
  today: string;
}

export interface DividendWeek {
  ticker: string;
  /** The week's Monday, 'YYYY-MM-DD'. */
  weekOf: string;
  /** Monday to Friday; null for a day nothing was paid. */
  amounts: readonly (number | null)[];
  today: string;
}

const todo = (): never => {
  throw new Error('not implemented');
};

export const dividendPayments = {
  async list(_db: Database, _ctx: HouseholdContext): Promise<DividendPayment[]> {
    return todo();
  },
  async add(_db: Database, _ctx: HouseholdContext, _input: NewDividend): Promise<DividendPayment> {
    return todo();
  },
  async saveWeek(_db: Database, _ctx: HouseholdContext, _week: DividendWeek): Promise<void> {
    return todo();
  },
  async remove(_db: Database, _ctx: HouseholdContext, _id: string): Promise<void> {
    return todo();
  },
};
