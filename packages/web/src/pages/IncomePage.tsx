import { formatMoney, hasInvestmentData, movesCard, type IncomeData } from '@withinmeans/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import { MonthNavigator } from '../shell/MonthNavigator';
import { useNoteMovesChanged } from '../shell/movesCard';
import { useSavedByQuickAdd } from '../shell/quickAdd/context';
import type { Route } from '../shell/Shell';
import { PHONE_QUERY, useMediaQuery } from '../shell/useMediaQuery';
import { DividendTab } from './investing/DividendTab';
import { EmptyIncome } from './investing/EmptyIncome';
import { MoneyMovesSection } from './investing/MoneyMovesSection';
import { OptionsTab } from './investing/OptionsTab';
import { PhoneLogIncome } from './investing/PhoneLogIncome';
import { PhoneMoneyMoves } from './investing/PhoneMoneyMoves';
import { SummaryTiles } from './investing/SummaryTiles';
import type { IncomeClient } from './investing/types';

export interface IncomePageProps {
  client: IncomeClient;
  onNavigate?: (route: Route) => void;
  /** The month to open on ("YYYY-MM"); this month when not given. */
  initialYm?: string;
  /** The tab to open on; Options when not given. */
  initialTab?: Tab;
  /** Opens on the phone's Money moves screen, as Home's "Open" asks. */
  initialMoves?: boolean;
}

const TABS = [
  { id: 'options', label: 'Options premiums' },
  { id: 'weekly', label: 'Weekly & daily dividends' },
  { id: 'monthly', label: 'Monthly dividends' },
] as const;

type Tab = (typeof TABS)[number]['id'];

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: IncomeData };

/** Spec §6.6: investment income and the month's money moves. */
export function IncomePage({
  client,
  onNavigate = () => {},
  initialYm,
  initialTab = 'options',
  initialMoves = false,
}: IncomePageProps) {
  const can = useCan();
  const noteMovesChanged = useNoteMovesChanged();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [problem, setProblem] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [logging, setLogging] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const phone = useMediaQuery(PHONE_QUERY);
  /** The phone's Log income screen, shown in place of the page. */
  const [logScreen, setLogScreen] = useState(false);
  const logButton = useRef<HTMLButtonElement>(null);
  const leftLogScreen = useRef(false);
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

  // Back from the Log income screen: focus returns to the button that opens it.
  useEffect(() => {
    if (logScreen || !leftLogScreen.current) return;
    leftLogScreen.current = false;
    // The empty page has no such button.
    (logButton.current ?? page.current)?.focus();
  }, [logScreen]);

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
            <p className="page-kicker">Investment income</p>
            <h1>Investment income</h1>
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
  const changeable = can.write && data.status !== 'closed';
  const isEmpty = !hasInvestmentData(data) && !logging;

  const showMonth = async (ym: string) => {
    const shown = data.ym;
    asked.current = ym;
    setProblem(null);
    setLogging(false);
    try {
      await reload();
    } catch {
      asked.current = shown;
      setProblem(GENERIC_ERROR);
    }
  };

  const logIncome = () => {
    if (phone) setLogScreen(true);
    else if (tab === 'options') setLogging(true);
    else setFocusSignal((n) => n + 1);
  };

  const logOptions = (on: boolean) => {
    if (phone && on) setLogScreen(true);
    else setLogging(on);
  };

  const tabProps = { data, client, changeable, reload: changed };

  /** This week's moves; only the current month has any. */
  const week = movesCard(data);
  // Asked for with nothing to show: forgotten, so a later change doesn't jump to it.
  if (movesScreen && week.kind !== 'ready') setMovesScreen(false);

  if (movesScreen && week.kind === 'ready') {
    return (
      <PhoneMoneyMoves
        {...tabProps}
        changeable={can.write && data.status === 'open'}
        week={week}
        onClose={() => {
          leftMovesScreen.current = true;
          setMovesScreen(false);
        }}
      />
    );
  }

  // Only opening it depends on the width: a phone turned on its side keeps what was typed.
  if (logScreen && changeable) {
    return (
      <PhoneLogIncome
        {...tabProps}
        tab={tab}
        onTab={setTab}
        onAccounts={() => onNavigate('accounts')}
        onClose={() => {
          leftLogScreen.current = true;
          setLogScreen(false);
        }}
      />
    );
  }

  return (
    <main ref={page} tabIndex={-1} className="page income-page">
      <header className="page-head">
        <div>
          <p className="page-kicker">Investment income</p>
          <MonthNavigator
            month={data.ym}
            status={data.status}
            headingLevel={1}
            onChange={(ym) => void showMonth(ym)}
          />
        </div>
        {changeable && !isEmpty && (
          <button ref={logButton} type="button" className="button" onClick={logIncome}>
            + Log income
          </button>
        )}
      </header>
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      {isEmpty ? (
        <EmptyIncome
          changeable={changeable}
          onLog={() => {
            setTab('options');
            logOptions(true);
          }}
          onHoldings={() => onNavigate('accounts')}
        />
      ) : (
        // Remade for another month, so open panels and half-typed forms don't follow.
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
                <small>{`${formatMoney(week.readyCents)} left · ${week.doneCount} of 4 done`}</small>
              </span>
              <span aria-hidden="true">→</span>
            </button>
          )}
          <SummaryTiles data={data} />
          <section className="card">
            <div className="segmented" role="tablist" aria-label="Kind of income">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={t.id === tab}
                  onClick={() => {
                    setTab(t.id);
                    setFocusSignal(0);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
              {tab === 'options' ? (
                <OptionsTab
                  {...tabProps}
                  logging={logging}
                  onLogging={logOptions}
                  onAccounts={() => onNavigate('accounts')}
                />
              ) : (
                <DividendTab key={tab} {...tabProps} type={tab} focusSignal={focusSignal} />
              )}
            </div>
          </section>
          <MoneyMovesSection {...tabProps} changeable={can.write} onNavigate={onNavigate} />
        </div>
      )}
    </main>
  );
}
