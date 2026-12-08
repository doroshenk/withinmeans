import type { MonthToStart, StartMonthData, StartMonthInput } from '@withinmeans/domain';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface StartMonthView {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  /** Null when there is no month to start yet. */
  start: StartMonthData | null;
}

export async function startMonthPage(_ctx: Ctx): Promise<StartMonthView> {
  throw new Error('not implemented');
}

export async function startNextMonth(_ctx: Ctx, _input: StartMonthInput): Promise<MonthToStart> {
  throw new Error('not implemented');
}
