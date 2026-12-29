import { BUCKETS, formatMoney, movesCard, type IncomeData } from '@withinmeans/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import { MonthNavigator } from '../shell/MonthNavigator';
import { useNoteMovesChanged } from '../shell/movesCard';
import { useSavedByQuickAdd } from '../shell/quickAdd/context';
import type { Route } from '../shell/Shell';
import { PHONE_QUERY, useMediaQuery } from '../shell/useMediaQuery';
import { MoneyMovesSection } from './investing/MoneyMovesSection';
import { PhoneMoneyMoves } from './investing/PhoneMoneyMoves';
import type { IncomeClient } from './investing/types';

export interface WeeklyAllocationPageProps {
  client: IncomeClient;
  onNavigate?: (route: Route) => void;
  /** The month to open on ("YYYY-MM"); this month when not given. */
  initialYm?: string;
  /** Opens on the phone's Money moves screen, as Home's "Open" and the More menu ask. */
  initialMoves?: boolean;
}

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: IncomeData };

/**
 * F-02: the month's money moves, week by week, and the prices that drive their suggestions. They
 * were part of Investment income (spec §6.6); the data is the same month of investment income.
 */
export function WeeklyAllocationPage({
  client,
  onNavigate = () => {},
  initialYm,
  initialMoves = false,
}: WeeklyAllocationPageProps) {
  const can = useCan();
  const noteMovesChanged = useNoteMovesChanged();
  const phone = useMediaQuery(PHONE_QUERY);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [problem, setProblem] = useState<string | null>(null);
  /** The phone's Money moves screen, shown in place of the page. */
  const [movesScreen, setMovesScreen] = useState(initialMoves);
  const movesButton = useRef<HTMLButtonElement>(null);
  const leftMovesScreen = useRef(false);
  const page = useRef<HTMLElement>(null);
  /** The month asked for; undefined means the household's current one. */
  const asked = useRef(initialYm);
  /** Counts the page's reloads, so that only the latest one's answer is shown. */
  const latest = useRef(0);

  const fetchMonth = useCallback(
    (ym: string | undefined) => client.incomePage.query(ym === undefined ? {} : { ym }),
    [client],
  );

  useEffect(() => {
    let cancelled = false;
    fetchMonth(initialYm).then(
      (data) => !cancelled && setLoad({ kind: 'ready', data }),
      () => !cancelled && setLoad({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [fetchMonth, initialYm]);

  /** Loads the month asked for; an answer overtaken by a later reload is dropped. */
  const reload = async () => {
    const mine = ++latest.current;
    const data = await fetchMonth(asked.current);
    if (latest.current === mine) setLoad({ kind: 'ready', data });
  };

  /** After a change: the sidebar card reads again too. */
  const changed = () => {
    noteMovesChanged();
    return reload();
  };

  useSavedByQuickAdd(() => void reload().catch(() => setProblem(GENERIC_ERROR)));

  // Back from the Money moves screen: focus returns to the card that opens it.
  useEffect(() => {
    if (movesScreen || !leftMovesScreen.current) return;
    leftMovesScreen.current = false;
    (movesButton.current ?? page.current)?.focus();
  }, [movesScreen]);

  if (load.kind !== 'ready') {
    return (
      <main className="page">
        <header className="page-head">
          <div>
            <p className="page-kicker">Weekly allocation</p>
            <h1>Weekly allocation</h1>
          </div>
        </header>
        {load.kind === 'loading' ? (
          <p role="status">Loading…</p>
        ) : (
          <p role="alert">{GENERIC_ERROR}</p>
        )}
      </main>
    );
  }

  const { data } = load;

  const showMonth = async (ym: string) => {
    const shown = data.ym;
    asked.current = ym;
    setProblem(null);
    try {
      await reload();
    } catch {
      asked.current = shown;
      setProblem(GENERIC_ERROR);
    }
  };

  const sectionProps = { data, client, reload: changed };

  /** This week's moves; only the current month has any. */
  const week = movesCard(data);
  // Asked for with nothing to show: forgotten, so a later change doesn't jump to it.
  if (movesScreen && week.kind !== 'ready') setMovesScreen(false);

  if (movesScreen && week.kind === 'ready') {
    return (
      <PhoneMoneyMoves
        {...sectionProps}
        changeable={can.write && data.status === 'open'}
        week={week}
        onClose={() => {
          leftMovesScreen.current = true;
          setMovesScreen(false);
        }}
      />
    );
  }

  return (
    <main ref={page} tabIndex={-1} className="page income-page">
      <header className="page-head">
        <div>
          <p className="page-kicker">Weekly allocation</p>
          <MonthNavigator
            month={data.ym}
            status={data.status}
            headingLevel={1}
            onChange={(ym) => void showMonth(ym)}
          />
        </div>
      </header>
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      {/* Remade for another month, so open weeks and half-typed amounts don't follow. */}
      <div key={data.ym} className="income-sections">
        {phone && week.kind === 'ready' && (
          <button
            ref={movesButton}
            type="button"
            className="moves-open"
            onClick={() => setMovesScreen(true)}
          >
            <span>
              <strong>This week’s money moves</strong>
              <small>{`${formatMoney(week.readyCents)} left · ${week.doneCount} of ${BUCKETS.length} done`}</small>
            </span>
            <span aria-hidden="true">→</span>
          </button>
        )}
        <MoneyMovesSection {...sectionProps} changeable={can.write} onNavigate={onNavigate} />
      </div>
    </main>
  );
}
