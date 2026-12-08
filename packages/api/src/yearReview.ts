import type { YearReviewPageData } from '@withinmeans/domain';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export async function yearReviewPage(ctx: Ctx, year?: number): Promise<YearReviewPageData> {
  throw new Error(`not implemented ${ctx.household.householdId} ${year}`);
}
