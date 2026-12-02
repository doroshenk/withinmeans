import { formatShortDate } from '@withinmeans/domain';
import { useCallback, useEffect, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import { BrokerageHoldings } from './accounts/BrokerageHoldings';
import type { HoldingsClient, HoldingsData } from './accounts/types';

export interface AccountsPageProps {
  client: HoldingsClient;
}

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: HoldingsData };

/**
 * Spec §6.5: the Accounts page. This ticket builds its brokerage holdings section; the account
 * tiles, forecast and Update balance come with P4-03 and P4-04.
 */
export function AccountsPage({ client }: AccountsPageProps) {
  const can = useCan();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    client.holdingsPage.query().then(
      (data) => !cancelled && setLoad({ kind: 'ready', data }),
      () => !cancelled && setLoad({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  const reload = useCallback(async () => {
    setLoad({ kind: 'ready', data: await client.holdingsPage.query() });
  }, [client]);

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <p className="page-kicker">
            {load.kind === 'ready'
              ? `Balances as of ${formatShortDate(load.data.today)}`
              : 'Balances'}
          </p>
          <h1>Accounts</h1>
        </div>
      </header>
      {load.kind === 'loading' && <p role="status">Loading…</p>}
      {load.kind === 'error' && <p role="alert">{GENERIC_ERROR}</p>}
      {load.kind === 'ready' && (
        <BrokerageHoldings
          data={load.data}
          client={client}
          changeable={can.write}
          reload={reload}
        />
      )}
    </main>
  );
}
