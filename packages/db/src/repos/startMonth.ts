import type { MonthToStart, StartMonthInput } from '@withinmeans/domain';
import type { HouseholdContext } from '../context.js';
import type { Database } from '../db.js';

export async function startMonth(
  _db: Database,
  _ctx: HouseholdContext,
  _input: StartMonthInput & { today: string; at: Date },
): Promise<MonthToStart> {
  throw new Error('not implemented');
}
