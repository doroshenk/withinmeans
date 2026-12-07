import { checkingForecast, formatShortDate, type ForecastData } from '@withinmeans/domain';
import { useCallback, useEffect, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import { useSavedByQuickAdd } from '../shell/quickAdd/context';
import { AccountTiles } from './accounts/AccountTiles';
import { BrokerageHoldings } from './accounts/BrokerageHoldings';
import { ForecastCard } from './accounts/ForecastCard';
import type {
  AccountsPageCalls,
  AccountsSummaryData,
  BalancesClient,
  BalancesData,
  ForecastClient,
  HoldingsClient,
  HoldingsData,
} from './accounts/types';
import { UpdateBalanceCard, type Picked } from './accounts/UpdateBalanceCard';
import { YourAccounts } from './accounts/YourAccounts';

export interface AccountsPageProps {
  client: HoldingsClient & BalancesClient & AccountsPageCalls & ForecastClient;
}

interface PageData {
  holdings: HoldingsData;
  balances: BalancesData;
  summary: AccountsSummaryData;
  forecast: ForecastData;
}

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: PageData };

async function fetchPage(client: AccountsPageProps['client']): Promise<PageData> {
  const [holdings, balances, summary, forecast] = await Promise.all([
    client.holdingsPage.query(),
    client.balancesPage.query(),
    client.accountsSummary.query(),
    client.forecastPage.query(),
  ]);
  return { holdings, balances, summary, forecast };
}

/** The primary checking account's name, when it is not the only checking account. */
function namedPrimary({ accounts }: BalancesData): string | undefined {
  const checking = accounts.filter((a) => a.type === 'checking');
  return checking.length > 1 ? checking.find((a) => a.isPrimaryChecking)?.name : undefined;
}

/**
 * Spec §6.5: the Accounts page: the tiles, the checking forecast, "Update a balance", the accounts
 * and the brokerage holdings.
 */
export function AccountsPage({ client }: AccountsPageProps) {
  const can = useCan();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [picked, setPicked] = useState<Picked | null>(null);
  const pick = (accountId: string) =>
    setPicked((last) => ({ accountId, turn: (last?.turn ?? 0) + 1 }));
  const first = load.kind === 'ready' ? load.data.balances.accounts[0] : undefined;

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
        {can.write && first !== undefined && (
          <button type="button" className="button" onClick={() => pick(first.id)}>
            Update balances
          </button>
        )}
      </header>
      {load.kind === 'loading' && <p role="status">Loading…</p>}
      {load.kind === 'error' && <p role="alert">{GENERIC_ERROR}</p>}
      {load.kind === 'ready' && (
        <>
          <AccountTiles
            summary={load.data.summary}
            lowestCents={checkingForecast(load.data.forecast)?.month.cents}
            primaryName={namedPrimary(load.data.balances)}
          />
          <div className="accounts-columns">
            <ForecastCard
              data={load.data.forecast}
              client={client}
              changeable={can.write}
              reload={reload}
            />
            <div className="accounts-side">
              {can.write && (
                <UpdateBalanceCard
                  data={load.data.balances}
                  client={client}
                  reload={reload}
                  picked={picked}
                />
              )}
              <YourAccounts
                data={load.data.balances}
                summary={load.data.summary}
                client={client}
                reload={reload}
                changeable={can.write}
                onUpdate={pick}
              />
            </div>
          </div>
          <div id="holdings">
            <BrokerageHoldings
              data={load.data.holdings}
              client={client}
              changeable={can.write}
              reload={reload}
            />
          </div>
        </>
      )}
    </main>
  );
}
