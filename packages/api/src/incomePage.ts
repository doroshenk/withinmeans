import type { IncomeData } from '@withinmeans/domain';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

/** Spec §6.6: what the Investment income page and the sidebar card work from. */
export function incomePage(_ctx: Ctx, _ym?: string): Promise<IncomeData> {
  throw new Error('not implemented');
}
