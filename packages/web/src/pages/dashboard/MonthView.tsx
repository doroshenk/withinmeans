import {
  BUCKET_LABELS,
  BUCKETS,
  formatMoney,
  monthLabel,
  type DashboardMonthView,
  type DashboardYear,
} from '@withinmeans/domain';

const STATUS_CHIP = {
  open: 'In progress',
  closed: 'Closed',
  'not-started': 'Not started',
} as const;

function statusClass(status: string | null): string {
  if (status === 'Over') return 'chip chip-over';
  if (status === 'Tight') return 'chip chip-tight';
  return 'chip chip-closed';
}

/** Spec §6.1: the month picker (12 chips, prev / next) and the month's four cards. */
export function MonthView({
  year,
  month,
  onSelect,
}: {
  year: DashboardYear;
  month: DashboardMonthView;
  onSelect: (ym: string) => void;
}) {
  const open = year.chips.filter((chip) => !chip.disabled);
  const at = open.findIndex((chip) => chip.ym === month.ym);
  const before = open[at - 1];
  const after = open[at + 1];
  const { covered } = month;
  const byType = `Options ${formatMoney(month.byType.options)} · Weekly ${formatMoney(month.byType.weekly)} · Monthly ${formatMoney(month.byType.monthly)} · Quarterly ${formatMoney(month.byType.quarterly)}`;
  return (
    <section className="card month-view" aria-label="Month view">
      <div className="month-nav">
        <button
          type="button"
          className="icon-button"
          aria-label="Previous month"
          disabled={before === undefined}
          onClick={() => before && onSelect(before.ym)}
        >
          ‹
        </button>
        <h2>{monthLabel(month.ym)}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Next month"
          disabled={after === undefined}
          onClick={() => after && onSelect(after.ym)}
        >
          ›
        </button>
        <span className="chip">{STATUS_CHIP[month.status]}</span>
      </div>
      <div className="month-chips" role="group" aria-label="Month">
        {year.chips.map((chip) => (
          <button
            key={chip.ym}
            type="button"
            disabled={chip.disabled}
            aria-pressed={chip.ym === month.ym}
            className={`month-chip${chip.tint === null ? '' : ` month-chip-${chip.tint}`}`}
            onClick={() => onSelect(chip.ym)}
          >
            <span>{chip.label}</span>
            <small>{chip.caption}</small>
          </button>
        ))}
      </div>
      <div className="month-cards">
        <div className="month-card">
          <p className="tile-label">Money in</p>
          <p className="tile-value">{formatMoney(month.moneyInCents)}</p>
          {month.moneyInChangeText !== null && (
            <p className="tile-growth">{month.moneyInChangeText}</p>
          )}
          <dl className="month-rows">
            <div>
              <dt>Paychecks &amp; other income</dt>
              <dd>{formatMoney(month.paychecksAndOtherCents)}</dd>
            </div>
            <div>
              <dt>Investments moved to checking</dt>
              <dd>{formatMoney(month.movedCents)}</dd>
            </div>
          </dl>
          {month.investmentCents > 0 && (
            <p className="tile-note">
              {`Of ${formatMoney(month.investmentCents)} investment income, the rest went to savings and reinvesting`}
            </p>
          )}
        </div>
        <div className="month-card">
          <p className="tile-label">Money out</p>
          <p className="tile-value">{formatMoney(month.moneyOutCents)}</p>
          {month.moneyOutChangeText !== null && (
            <p className="tile-growth">{month.moneyOutChangeText}</p>
          )}
          <dl className="month-rows">
            <div>
              <dt>Spent of money in</dt>
              <dd>{month.spentPct === null ? '–' : `${month.spentPct}%`}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                {month.statusLabel !== null && (
                  <span className={statusClass(month.statusLabel)}>{month.statusLabel}</span>
                )}
              </dd>
            </div>
          </dl>
        </div>
        <div className="month-card month-card-net">
          <p className="tile-label">Net for the month</p>
          <p className="tile-value">{formatMoney(month.netCents)}</p>
          {month.netChangeText !== null && <p className="tile-growth">{month.netChangeText}</p>}
          <dl className="month-rows">
            <div>
              <dt>Savings rate</dt>
              <dd>{month.savingsRatePct === null ? '–' : `${month.savingsRatePct}%`}</dd>
            </div>
            {covered !== null && covered.count > 0 && (
              <div>
                <dt>Bills covered by investments</dt>
                <dd>{`${covered.fullCount} of ${covered.count}`}</dd>
              </div>
            )}
          </dl>
        </div>
        <div className="month-card">
          <p className="tile-label">Investment income moved</p>
          <p className="tile-note">{byType}</p>
          <dl className="month-rows">
            {BUCKETS.map((bucket) => (
              <div key={bucket}>
                <dt>{BUCKET_LABELS[bucket]}</dt>
                <dd>{formatMoney(month.byBucket[bucket])}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
