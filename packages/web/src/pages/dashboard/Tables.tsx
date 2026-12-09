import {
  formatMoney,
  type BillsCovered,
  type DashboardMonthView,
  type DashboardYear,
  type YearRow,
} from '@withinmeans/domain';
import { SectionState } from './SectionState';

const WHOLE = { whole: true };

function chipClass(status: YearRow['status']): string {
  if (status === 'over') return 'chip chip-over';
  if (status === 'tight') return 'chip chip-tight';
  return 'chip chip-closed';
}

const STATUS_TEXT = { within: 'Within means', tight: 'Tight', over: 'Over' } as const;

/** Spec §5.7, §6.1: how far the money moved to checking goes through the recurring bills. */
export function CoveredCard({
  month,
  covered,
  year,
  onMoves,
}: {
  month: DashboardMonthView;
  covered: BillsCovered | null;
  year: DashboardYear;
  /** Undefined for a member who can't check off moves. */
  onMoves: (() => void) | undefined;
}) {
  return (
    <section className="card" aria-label="Recurring bills paid by your investments">
      <h2>Recurring bills paid by your investments</h2>
      <p className="help">
        {`${month.name} · The investment income sent to checking is applied to your recurring bills, smallest first.`}
      </p>
      {covered === null || covered.count === 0 ? (
        <p className="help">No recurring bills this month.</p>
      ) : (
        <>
          {month.status === 'open' && covered.coveredCents === 0 && (
            <SectionState
              mark="0"
              title="Nothing moved to checking yet"
              text="Coverage counts only what has actually been moved. Each move to checking fills in your smallest bills first."
              {...(onMoves && { action: { label: 'Go to money moves →', onClick: onMoves } })}
            />
          )}
          <div className="covered-head">
            <p className="covered-big">
              <strong>{`${covered.fullCount} of ${covered.count}`}</strong>
              <span>bills fully covered</span>
            </p>
            <p className="tile-note">
              {`${formatMoney(covered.coveredCents)} moved to checking so far (${formatMoney(month.plannedCheckingCents)} planned)`}
              {covered.pct !== null &&
                ` · ${covered.pct}% of ${formatMoney(covered.totalCents)} in recurring bills`}
            </p>
          </div>
          <table className="covered-table" aria-label="Recurring bills, smallest first">
            <thead>
              <tr>
                <th>Bill</th>
                <th>Amount</th>
                <th>Covered</th>
              </tr>
            </thead>
            <tbody>
              {covered.rows.map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td>{formatMoney(row.amountCents)}</td>
                  <td>
                    {row.state === 'full' && 'Covered'}
                    {row.state === 'partial' &&
                      `${formatMoney(row.coveredCents)} of ${formatMoney(row.amountCents)}`}
                    {row.state === 'not-yet' && 'Not yet'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {covered.next !== null && (
            <div className="next-bill">
              <p className="tile-label">Next bill to cover</p>
              <p className="tile-value">{covered.next.name}</p>
              <p className="tile-note">
                {`${formatMoney(covered.next.neededCents)} more a month to checking finishes it.`}
              </p>
              <p className="tile-note">
                {`To cover every recurring bill: ${formatMoney(covered.shortCents)} more a month.`}
              </p>
            </div>
          )}
        </>
      )}
      <ul className="visually-hidden" aria-label="Share of recurring bills covered, in words">
        {year.coverageTrend.map((m) => (
          <li
            key={m.ym}
          >{`${m.ym}: ${m.pct === null ? 'no recurring bills' : `${m.pct}% covered`}`}</li>
        ))}
      </ul>
    </section>
  );
}

/** Spec §6.1: paychecks & other, moved to checking, expenses, net and status for each month. */
export function MonthTable({ year }: { year: DashboardYear }) {
  const rows = year.totals.rows.filter((row) => row.started);
  return (
    <section className="card" aria-label="Month by month section">
      <h2>Month by month</h2>
      <table className="month-table" aria-label="Month by month">
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Paychecks &amp; other</th>
            <th scope="col">Moved to checking</th>
            <th scope="col">Expenses</th>
            <th scope="col">Net</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.ym}>
              <th scope="row">{`${row.name} ${row.ym.slice(0, 4)}`}</th>
              <td>{formatMoney(row.paychecksAndOtherCents, WHOLE)}</td>
              <td>{formatMoney(row.movedCents, WHOLE)}</td>
              <td>{formatMoney(row.moneyOutCents, WHOLE)}</td>
              <td>{formatMoney(row.netCents, WHOLE)}</td>
              <td>
                {row.status !== null && (
                  <span className={chipClass(row.status)}>
                    {`${STATUS_TEXT[row.status]}${row.spentPct === null ? '' : ` · ${row.spentPct} %`}`}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
