import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@withinmeans/api';
import { useEffect, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import { RoleProvider } from '../permissions';
import { saveFile as saveToDisk } from '../saveFile';
import { Shell, type Route } from '../shell/Shell';
import { PHONE_QUERY, useMediaQuery } from '../shell/useMediaQuery';
import { DashboardPage } from './DashboardPage';
import type { DashboardClient } from './dashboard/types';
import { DownloadData } from './DownloadData';
import { NoHousehold, type NoHouseholdProps } from './NoHousehold';

export type MeResult = inferRouterOutputs<AppRouter>['me'];

export type ExportResult = inferRouterOutputs<AppRouter>['exportData'];

export interface HelloProps {
  client: DashboardClient & {
    me: { query: () => Promise<MeResult> };
    exportData: { query: () => Promise<ExportResult> };
  };
  /** Saves a downloaded file; injected so tests can watch it. */
  saveFile?: (name: string, text: string) => void;
  onSignOut?: () => void;
  sessionEmail?: NoHouseholdProps['sessionEmail'];
  /** Opens the setup wizard (spec §3). */
  onStartSetup?: () => void;
  /** The sidebar or tab bar asked for another page. */
  onNavigate?: (route: Route) => void;
  /** H-09: opens the member's two-step sign-in settings. */
  onTwoFactor?: (() => void) | undefined;
}

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; me: MeResult };

export function Hello({
  client,
  onSignOut,
  sessionEmail,
  onStartSetup,
  onNavigate = () => {},
  saveFile = saveToDisk,
  onTwoFactor,
}: HelloProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  // The phone Home greets by itself (design/Phone.png).
  const phone = useMediaQuery(PHONE_QUERY);

  useEffect(() => {
    let cancelled = false;
    client.me.query().then(
      (me) => !cancelled && setState({ kind: 'ready', me }),
      () => !cancelled && setState({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  const homeless = state.kind === 'ready' && state.me.household === null;

  return (
    <RoleProvider role={state.kind === 'ready' ? state.me.household?.role : undefined}>
      <Shell route="dashboard" onNavigate={onNavigate}>
        <main className="hello">
          {state.kind === 'loading' && <p role="status">Loading…</p>}
          {state.kind === 'error' && <p role="alert">{GENERIC_ERROR}</p>}
          {state.kind === 'ready' && state.me.household === null && (
            <NoHousehold
              email={state.me.user?.email}
              sessionEmail={sessionEmail}
              onSignOut={onSignOut}
            />
          )}
          {state.kind === 'ready' && state.me.household !== null && (
            <>
              {!phone && (
                <>
                  <h2 className="greeting">{`Hello ${state.me.user?.name ?? 'there'}`}</h2>
                  <p>{state.me.household.name}</p>
                </>
              )}
              <DashboardPage
                client={client}
                onNavigate={onNavigate}
                onStartSetup={onStartSetup}
                name={state.me.user?.name}
              />
              {onStartSetup && state.me.household.role !== 'view' && (
                <button type="button" className="button" onClick={onStartSetup}>
                  Start setting up
                </button>
              )}
              <DownloadData exportData={() => client.exportData.query()} saveFile={saveFile} />
              {onTwoFactor && (
                <button type="button" className="button button-quiet" onClick={onTwoFactor}>
                  Two-step sign-in
                </button>
              )}
            </>
          )}
          {/* The no-household message has its own. */}
          {onSignOut && !homeless && (
            <button type="button" className="button button-quiet" onClick={onSignOut}>
              Sign out
            </button>
          )}
        </main>
      </Shell>
    </RoleProvider>
  );
}
