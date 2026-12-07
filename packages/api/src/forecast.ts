import type { ForecastData } from '@withinmeans/domain';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export function forecastPage(_ctx: Ctx): Promise<ForecastData> {
  throw new Error('not implemented');
}
