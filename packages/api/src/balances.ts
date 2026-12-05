import type { SetupAccountType } from '@withinmeans/domain';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface BalanceAccountView {
  id: string;
  name: string;
  type: SetupAccountType;
  balanceCents: number | null;
  /** "YYYY-MM-DD"; null until a balance is entered. */
  balanceDate: string | null;
}

export interface BalancesPageView {
  today: string;
  accounts: BalanceAccountView[];
}

export function balancesPage(_ctx: Ctx): Promise<BalancesPageView> {
  throw new Error('not implemented');
}

export function updateBalance(
  _ctx: Ctx,
  _input: { accountId: string; date: string; balanceCents: number },
): Promise<void> {
  throw new Error('not implemented');
}
