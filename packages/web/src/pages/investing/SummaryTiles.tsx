import {
  BUCKETS,
  formatMoney,
  incomeMonth,
  monthChangeText,
  splitCaption,
  type IncomeData,
  type IncomeType,
} from '@withinmeans/domain';

const TILES: { type: IncomeType; label: string }[] = [
  { type: 'options', label: 'Options premiums' },
  { type: 'weekly', label: 'Weekly & daily dividends' },
  { type: 'monthly', label: 'Monthly dividends' },
];

/** The four tiles at the top of design/Income.png. */
export function SummaryTiles({ data }: { data: IncomeData }) {
  const { income, splits } = incomeMonth(data);
  const change = monthChangeText(data);
  return (
    <section className="tiles" aria-label="This month’s investment income">
      {TILES.map(({ type, label }) => (
        <div key={type} className="tile">
          <p className="tile-label">
            <span className={`dot dot-${type}`} aria-hidden="true" />
            {label}
          </p>
          <p className="tile-value">{formatMoney(income.totals[type])}</p>
          {splits && (
            <>
              <span className="split-line" aria-hidden="true">
                {BUCKETS.map((bucket) => (
                  <span
                    key={bucket}
                    className={`bucket-${bucket}`}
                    style={{ flexGrow: splits[type][bucket] }}
                  />
                ))}
              </span>
              <p className="tile-note">{splitCaption(splits[type])}</p>
            </>
          )}
        </div>
      ))}
      <div className="tile tile-next">
        <p className="tile-label">Total this month</p>
        <p className="tile-value">{formatMoney(income.totalCents)}</p>
        {change !== null && <p className="tile-note">{change}</p>}
      </div>
    </section>
  );
}
