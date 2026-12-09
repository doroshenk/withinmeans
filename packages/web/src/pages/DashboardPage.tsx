import {
  dashboardMonth,
  dashboardYear,
  firstMonthChecklist,
  hasHistory,
  nothingRecorded,
  onlyMonth,
  type DashboardData,
  type FirstMonthItem,
  type SetupProgress,
  type ForecastData,
  monthOfDate,
} from '@withinmeans/domain';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import type { Route } from '../shell/Shell';
import { PHONE_QUERY, useMediaQuery } from '../shell/useMediaQuery';
import { MoneyChart, TypeChart, WhereItWent } from './dashboard/Charts';
import { DashboardEmptyPanel, DashboardPreview, FirstMonth, NewYear } from './dashboard/Empty';
import { ForecastLine } from './dashboard/ForecastLine';
import { MonthView } from './dashboard/MonthView';
import { MonthVerdictCard, PhoneGreeting } from './dashboard/PhoneHome';
import { SectionState } from './dashboard/SectionState';
import { CoveredCard, MonthTable } from './dashboard/Tables';
import { ThisWeek } from './dashboard/ThisWeek';
import type { DashboardClient, WeekData } from './dashboard/types';
import { VerdictBanner, YearHeader, YearTiles } from './dashboard/YearParts';
import { StartBanner } from './startMonth/StartBanner';

export interface DashboardPageProps {
  client: DashboardClient;
  /** The member's name, for the phone Home's greeting. */
  name?: string | undefined;
  /** A link asked for another page. */
  onNavigate?: (route: Route) => void;
  /** Opens the setup wizard. */
  onStartSetup?: (() => void) | undefined;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; data: DashboardData; pending: boolean };

/** Spec §6.1: the year at a glance; on a phone, the §6.15 Home with the year behind a button. */
export function DashboardPage({
  client,
  name,
  onNavigate = () => {},
  onStartSetup = () => {},
}: DashboardPageProps) {
  const can = useCan();
  /** Null until read, and if it cannot be: the checklist is an extra. */
  const [progress, setProgress] = useState<SetupProgress | null>(null);
  const phone = useMediaQuery(PHONE_QUERY);
  const [wholeYear, setWholeYear] = useState(false);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [selected, setSelected] = useState<string | null>(null);
  /** Undefined while loading; null when it could not be loaded. */
  const [forecast, setForecast] = useState<ForecastData | null | undefined>(undefined);
  /** Counts the loads, so that only the latest one's answer is shown. */
  const latest = useRef(0);
  /** The year last asked for; undefined for this year. */
  const asked = useRef<number | undefined>(undefined);

  const fetchYear = useCallback(
    (year: number | undefined) => {
      const mine = ++latest.current;
      asked.current = year;
      setLoad((now) => (now.kind === 'ready' ? { ...now, pending: true } : { kind: 'loading' }));
      client.dashboardPage.query(year === undefined ? {} : { year }).then(
        (data) => {
          if (mine !== latest.current) return;
          setLoad({ kind: 'ready', data, pending: false });
          setSelected(dashboardYear(data).defaultYm);
        },
        () => mine === latest.current && setLoad({ kind: 'error' }),
      );
    },
    [client],
  );

  useEffect(() => fetchYear(undefined), [fetchYear]);

  /** Undefined while loading; null when it could not be loaded. */
  const [week, setWeek] = useState<WeekData | null | undefined>(undefined);

  // The forecast line is an extra: without it, the rest of the page still shows.
  useEffect(() => {
    let cancelled = false;
    client.forecastPage.query().then(
      (data) => !cancelled && setForecast(data),
      () => !cancelled && setForecast(null),
    );
    client.weekPage.query().then(
      (data) => !cancelled && setWeek(data),
      () => !cancelled && setWeek(null),
    );
    client.setupProgress.query().then(
      (steps) =>
        !cancelled &&
        setProgress(Object.fromEntries(steps.map(({ step, status }) => [step, status]))),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  /** After something on This week is marked: the list, the forecast and the year all change. */
  const reload = useCallback(async () => {
    const mine = ++latest.current;
    const year = asked.current;
    const [nextWeek, nextForecast, nextYear] = await Promise.all([
      client.weekPage.query(),
      client.forecastPage.query().catch(() => null),
      client.dashboardPage.query(year === undefined ? {} : { year }),
    ]);
    setWeek(nextWeek);
    setForecast(nextForecast);
    // Another year may have been asked for meanwhile; the month picked stays picked.
    if (mine === latest.current) setLoad({ kind: 'ready', data: nextYear, pending: false });
  }, [client]);

  const data = load.kind === 'ready' ? load.data : undefined;
  const year = useMemo(() => (data === undefined ? undefined : dashboardYear(data)), [data]);
  const month = useMemo(
    () => (data === undefined || selected === null ? undefined : dashboardMonth(data, selected)),
    [data, selected],
  );

  if (load.kind === 'loading') return <p role="status">Loading…</p>;
  if (load.kind === 'error' || data === undefined || year === undefined) {
    return <p role="alert">{GENERIC_ERROR}</p>;
  }
  const todayYm = monthOfDate(data.today);
  const current = Number(todayYm.slice(0, 4));
  const empty = year.empty || month === undefined;
  const thisYear = data.year === current;
  /** The phone Home, which is only ever about this year. */
  const home = phone && thisYear;
  const showYear = !home || wholeYear;
  const thisWeek = thisYear && week !== undefined && (
    <ThisWeek
      week={week}
      forecast={forecast}
      client={client}
      onNavigate={onNavigate}
      reload={reload}
      phone={phone}
    />
  );
  // A year with one month may be a new household's first: wait to know before drawing it.
  const oneMonth = year.totals.rows.filter((row) => row.started).length === 1;
  if (thisYear && oneMonth && week === undefined) return <p role="status">Loading…</p>;
  /** Spec §6.14: before anything is recorded, the year's figures give way to the empty state. */
  const quiet = week != null ? nothingRecorded(data, week) : null;
  const waitingForChart = week != null && onlyMonth(data, week) !== null;
  const newYear =
    empty && thisYear && (data.toStart !== null || (week != null && hasHistory(week)));
  const list =
    can.write && thisYear && week != null && progress !== null
      ? firstMonthChecklist({ progress, data, week })
      : null;
  const openItem = (to: FirstMonthItem['to']) => (to === 'setup' ? onStartSetup() : onNavigate(to));
  const checklist = list !== null && <FirstMonth checklist={list} onOpen={openItem} />;
  const yearHeader = (
    <YearHeader
      year={data.year}
      current={current}
      onYear={fetchYear}
      onReview={() => onNavigate('year-in-review')}
      sub={phone}
    />
  );
  if (quiet !== null) {
    return (
      <div className="dashboard" aria-busy={load.kind === 'ready' && load.pending}>
        <StartBanner toStart={data.toStart} onStart={() => onNavigate('start-month')} />
        {phone ? <PhoneGreeting today={data.today} name={name} /> : yearHeader}
        <DashboardEmptyPanel month={quiet.month} onNavigate={onNavigate} />
        {checklist}
        {phone && forecast != null && <ForecastLine data={forecast} onNavigate={onNavigate} />}
        {thisWeek}
        <DashboardPreview />
      </div>
    );
  }
  return (
    <div className="dashboard" aria-busy={load.kind === 'ready' && load.pending}>
      <StartBanner toStart={data.toStart} onStart={() => onNavigate('start-month')} />
      {phone && <PhoneGreeting today={data.today} name={name} />}
      {home && (
        <>
          <MonthVerdictCard month={dashboardMonth(data, todayYm)} />
          {forecast != null && <ForecastLine data={forecast} onNavigate={onNavigate} />}
          {thisWeek}
          {checklist}
          <button
            type="button"
            className="button button-quiet"
            aria-expanded={wholeYear}
            onClick={() => setWholeYear((shown) => !shown)}
          >
            {wholeYear ? 'Hide the whole year' : 'See the whole year'}
          </button>
        </>
      )}
      {showYear && (
        <>
          {yearHeader}
          {newYear ? (
            <NewYear year={current} onNavigate={onNavigate} />
          ) : empty ? (
            <>
              <section className="card empty-main" aria-label="Nothing started">
                <h2>{`${data.year} hasn’t started yet.`}</h2>
                <p className="help">
                  Months appear here once you start them. Switch back to a year with months to see
                  it.
                </p>
              </section>
              {/* The phone Home already lists it. */}
              {!home && checklist}
              <DashboardPreview />
            </>
          ) : (
            <>
              <VerdictBanner year={year} />
              {!phone && checklist}
              {!phone && thisWeek}
              <YearTiles year={year} />
              <MonthView year={year} month={month} onSelect={setSelected} />
              {!waitingForChart ? (
                <MoneyChart year={year} selected={selected} onSelect={setSelected} />
              ) : (
                <section className="card" aria-label="Money in vs. money out chart">
                  <SectionState
                    mark="–"
                    title="Not enough months yet"
                    text="The chart starts with your second month. Until then, see this one on Bills & cash flow."
                    action={{ label: 'Open this month →', onClick: () => onNavigate('bills') }}
                  />
                </section>
              )}
              <CoveredCard
                month={month}
                covered={month.covered}
                year={year}
                onMoves={can.write ? () => onNavigate('money-moves') : undefined}
              />
              <div className="dash-pair">
                <TypeChart year={year} />
                <WhereItWent year={year} />
              </div>
              <MonthTable year={year} />
            </>
          )}
        </>
      )}
    </div>
  );
}
