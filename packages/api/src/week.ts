import type { HouseholdWeek } from '@withinmeans/domain';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export type WeekView = Omit<HouseholdWeek, 'forecast'> & { today: string };

export function weekPage(_ctx: Ctx): Promise<WeekView> {
  throw new Error('not implemented');
}
