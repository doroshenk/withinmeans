import { formatShortDate } from '@withinmeans/domain';
import { useCallback, useEffect, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import { useSavedByQuickAdd } from '../shell/quickAdd/context';
import { BrokerageHoldings } from './accounts/BrokerageHoldings';
import type { BalancesClient, BalancesData, HoldingsClient, HoldingsData } from './accounts/types';
import { UpdateBalanceCard } from './accounts/UpdateBalanceCard';

export interface AccountsPageProps {
  client: HoldingsClient & BalancesClient;
}

interface PageData {
  holdings: HoldingsData;
  balances: BalancesData;
}

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: PageData };

async function fetchPage(client: AccountsPageProps['client']): Promise<PageData> {
  const [holdings, balances] = await Promise.all([
    client.holdingsPage.query(),
    client.balancesPage.query(),
  ]);
  return { holdings, balances };
}

/**
 * Spec §6.5: the Accounts page, so far "Update a balance" and the brokerage holdings. The account
 * tiles, the expected balance and the forecast come with P4-03 and P4-04.
 */
export function AccountsPage({ client }: AccountsPageProps) {
  const can = useCan();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetchPage(client).then(
      (data) => !cancelled && setLoad({ kind: 'ready', data }),
      () => !cancelled && setLoad({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  const reload = useCallback(async () => {
    setLoad({ kind: 'ready', data: await fetchPage(client) });
  }, [client]);
  // If this reload fails, what is shown is kept.
  useSavedByQuickAdd(() => void reload().catch(() => {}));

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <p className="page-kicker">
            {load.kind === 'ready'
              ? `Balances as of ${formatShortDate(load.data.holdings.today)}`
              : 'Balances'}
          </p>
          <h1>Accounts</h1>
        </div>
      </header>
      {load.kind === 'loading' && <p role="status">Loading…</p>}
      {load.kind === 'error' && <p role="alert">{GENERIC_ERROR}</p>}
      {load.kind === 'ready' && (
        <>
          {can.write && (
            <UpdateBalanceCard data={load.data.balances} client={client} reload={reload} />
          )}
          <BrokerageHoldings
            data={load.data.holdings}
            client={client}
            changeable={can.write}
            reload={reload}
          />
        </>
      )}
    </main>
  );
}
