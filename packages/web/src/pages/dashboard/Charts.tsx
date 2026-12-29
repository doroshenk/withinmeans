import {
  BUCKET_LABELS,
  formatMoney,
  type DashboardYear,
  type TypeMonth,
} from '@withinmeans/domain';

const WHOLE = { whole: true };

/** A bar's height as a percent of the tallest one; always a little visible when there is any. */
function height(cents: number, tallest: number): string {
  return tallest <= 0 || cents <= 0 ? '0%' : `${Math.max(2, Math.round((cents * 100) / tallest))}%`;
}

/** Spec §6.1: a bar pair per month; clicking a month selects it. */
export function MoneyChart({
  year,
  selected,
  onSelect,
}: {
  year: DashboardYear;
  selected: string | null;
  onSelect: (ym: string) => void;
}) {
  const tallest = Math.max(0, ...year.bars.flatMap((b) => [b.moneyInCents, b.moneyOutCents]));
  return (
    <section className="card" aria-label="Money in vs. money out chart">
      <div className="card-head">
        <div>
          <h2>Money in vs. money out</h2>
          <p className="help">Tap a month, or use the month picker above</p>
        </div>
        <p className="legend">
          <span className="key key-in" /> Money in <span className="key key-out" /> Expenses
        </p>
      </div>
      <figure className="chart" aria-label="Money in vs. money out">
        <div className="chart-bars">
          {year.bars.map((bar) => {
            const columns = (
              <>
                <span className="chart-pair">
                  <span
                    className="bar bar-in"
                    style={{ height: height(bar.moneyInCents, tallest) }}
                  />
                  <span
                    className="bar bar-out"
                    style={{ height: height(bar.moneyOutCents, tallest) }}
                  />
                </span>
                <span className="chart-label">{bar.label}</span>
              </>
            );
            return bar.started ? (
              <button
                key={bar.ym}
                type="button"
                className={`chart-col${bar.ym === selected ? ' chart-col-on' : ''}`}
                aria-label={bar.text}
                aria-pressed={bar.ym === selected}
                onClick={() => onSelect(bar.ym)}
              >
                {columns}
              </button>
            ) : (
              <span key={bar.ym} className="chart-col chart-col-idle">
                {columns}
              </span>
            );
          })}
        </div>
        <ul className="visually-hidden" aria-label="Money in vs. money out, in words">
          {year.bars.map((bar) => (
            <li key={bar.ym}>{bar.text}</li>
          ))}
        </ul>
      </figure>
    </section>
  );
}

function stackTotal(month: TypeMonth): number {
  const { options, weekly, monthly, quarterly } = month.income;
  return Math.max(0, options) + weekly + monthly + quarterly;
}

/** Spec §6.1: investment income by type, stacked by month. */
export function TypeChart({ year }: { year: DashboardYear }) {
  const tallest = Math.max(0, ...year.typeMonths.map(stackTotal));
  const { typeTotals } = year;
  return (
    <section className="card" aria-label="Investment income, by type">
      <h2>Investment income, by type</h2>
      <p className="help">Options premiums, and weekly, monthly and quarterly dividends</p>
      <p className="legend">
        <span className="key key-options" />
        <span>{`Options ${formatMoney(typeTotals.options, WHOLE)}`}</span>
        <span className="key key-weekly" />
        <span>{`Weekly ${formatMoney(typeTotals.weekly, WHOLE)}`}</span>
        <span className="key key-monthly" />
        <span>{`Monthly ${formatMoney(typeTotals.monthly, WHOLE)}`}</span>
        <span className="key key-quarterly" />
        <span>{`Quarterly ${formatMoney(typeTotals.quarterly, WHOLE)}`}</span>
      </p>
      <figure className="chart chart-small" aria-hidden="true">
        <div className="chart-bars">
          {year.typeMonths.map((month) => (
            <span key={month.ym} className="chart-col chart-col-idle">
              <span className="chart-stack">
                <span
                  className="bar bar-quarterly"
                  style={{ height: height(month.income.quarterly, tallest) }}
                />
                <span
                  className="bar bar-monthly"
                  style={{ height: height(month.income.monthly, tallest) }}
                />
                <span
                  className="bar bar-weekly"
                  style={{ height: height(month.income.weekly, tallest) }}
                />
                <span
                  className="bar bar-options"
                  style={{ height: height(month.income.options, tallest) }}
                />
              </span>
              <span className="chart-label">{month.label}</span>
            </span>
          ))}
        </div>
      </figure>
      <ul className="visually-hidden" aria-label="Investment income by type, in words">
        {year.typeMonths.map((month) => (
          <li key={month.ym}>{month.text}</li>
        ))}
      </ul>
    </section>
  );
}

/** Spec §6.1: where the year's investment income went, by bucket. */
export function WhereItWent({ year }: { year: DashboardYear }) {
  return (
    <section className="card" aria-label="Where it went">
      <h2>Where it went</h2>
      <p className="help">Investment income moved this year, by bucket</p>
      <ul className="where-list">
        {year.buckets.map((share) => (
          <li key={share.bucket}>
            <span>{BUCKET_LABELS[share.bucket]}</span>
            <strong>
              {formatMoney(share.cents)}
              {share.pct !== null && ` · ${share.pct}%`}
            </strong>
            <span className={`where-bar where-${share.bucket}`}>
              <span style={{ width: `${share.pct ?? 0}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
