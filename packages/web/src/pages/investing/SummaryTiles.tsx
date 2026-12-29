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
  { type: 'quarterly', label: 'Quarterly dividends' },
];

/**
 * The tiles at the top of design/Income.png. Quarterly dividends get a tile (F-04) only for a
 * household with a quarterly payer, or quarterly income that month.
 */
export function SummaryTiles({ data }: { data: IncomeData }) {
  const { income, splits } = incomeMonth(data);
  const change = monthChangeText(data);
  const quarterly =
    income.totals.quarterly !== 0 || data.holdings.some((h) => h.payFrequency === 'quarterly');
  const tiles = TILES.filter((tile) => quarterly || tile.type !== 'quarterly');
  return (
    <section
      className={quarterly ? 'tiles tiles-five' : 'tiles'}
      aria-label="This month’s investment income"
    >
      {tiles.map(({ type, label }) => (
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
