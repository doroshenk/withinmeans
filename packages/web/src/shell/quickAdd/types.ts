import type { BalancesClient, HoldingsClient } from '../../pages/accounts/types';
import type { BillsPageClient } from '../../pages/bills/types';
import type { IncomeClient } from '../../pages/investing/types';
import type { PaychecksPageClient } from '../../pages/paychecks/types';

/** The calls Quick Add makes: each page's own, so both save the same record. */
export type QuickAddClient = Pick<
  BillsPageClient,
  'billsPage' | 'addBill' | 'removeBill' | 'saveCardStatement'
> &
  Pick<
    PaychecksPageClient,
    | 'paychecksPage'
    | 'markPaycheckReceived'
    | 'unmarkPaycheckReceived'
    | 'otherIncome'
    | 'addOtherIncome'
    | 'removeOtherIncome'
  > &
  Pick<
    IncomeClient,
    'incomePage' | 'logDividend' | 'removeDividend' | 'logOptionTrade' | 'removeOptionTrade'
  > &
  Pick<HoldingsClient, 'holdingsPage' | 'recordShareTrade'> &
  BalancesClient;
