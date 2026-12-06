import type { DashboardData } from '@withinmeans/domain';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

/** Spec §6.1: the Dashboard's year. */
export async function dashboardPage(_ctx: Ctx, _year?: number): Promise<DashboardData> {
  throw new Error('not implemented');
}
