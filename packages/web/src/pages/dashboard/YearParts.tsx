import { formatMoney, type DashboardYear } from '@withinmeans/domain';

const WHOLE = { whole: true };

/** The page title and the previous / current / next year switcher. */
export function YearHeader({
  year,
  current,
  onYear,
  onReview,
  sub = false,
}: {
  /** The year shown. */
  year: number;
  /** The household's current year: the switcher is always last, this and next year. */
  current: number;
  onYear: (year: number) => void;
  onReview: () => void;
  /** Under another page heading (the phone Home), so not the page's own. */
  sub?: boolean;
}) {
  const Title = sub ? 'h2' : 'h1';
  return (
    <header className="page-head dash-head">
      <Title>{`Your ${year} at a glance`}</Title>
      <div className="dash-actions">
        <div className="seg" role="group" aria-label="Year">
          {[current - 1, current, current + 1].map((y) => (
            <button
              key={y}
              type="button"
              aria-pressed={y === year}
              className={y === year ? 'seg-on' : undefined}
              onClick={() => y !== year && onYear(y)}
            >
              {y}
            </button>
          ))}
        </div>
        <button type="button" className="button button-quiet" onClick={onReview}>
          Year in review
        </button>
      </div>
    </header>
  );
}

/** Spec §5.6: "You've spent 84% of what came in…" and what has been saved so far. */
export function VerdictBanner({ year }: { year: DashboardYear }) {
  return (
    <section className="verdict card" aria-label="Year verdict">
      <div>
        <h2>{year.headline ?? 'Nothing has come in yet.'}</h2>
        <p>{year.totals.verdict}</p>
      </div>
      <p className="verdict-saved">
        <span>Saved so far</span>
        <strong>{formatMoney(year.totals.keptCents, WHOLE)}</strong>
      </p>
    </section>
  );
}

/** "Jan – Nov": the months the year totals cover. */
function coverage(year: DashboardYear): string {
  const names = year.totals.rows.filter((row) => row.started).map((row) => row.name.slice(0, 3));
  return names.length < 2 ? (names[0] ?? '') : `${names[0]} – ${names[names.length - 1]}`;
}

function growth(year: DashboardYear): string | null {
  const pct = year.totals.investmentGrowthPct;
  if (pct === null) return null;
  const names = year.totals.rows.filter((row) => row.started).map((row) => row.name.slice(0, 3));
  const first = names[0];
  const last = names[names.length - 1];
  return `${pct < 0 ? '↓' : '↑'} ${Math.abs(pct)}% ${first} → ${last}`;
}

/** Spec §6.1: money in, total spent, savings rate and investment income for the year. */
export function YearTiles({ year }: { year: DashboardYear }) {
  const { totals } = year;
  const moved = totals.investmentMovedPct;
  const up = growth(year);
  return (
    <section className="tiles" aria-label="Year tiles">
      <div className="tile">
        <p className="tile-label">Money in</p>
        <p className="tile-value">{formatMoney(totals.moneyInCents, WHOLE)}</p>
        <p className="tile-note">{`${coverage(year)} · paychecks, other income + moved to checking`}</p>
      </div>
      <div className="tile">
        <p className="tile-label">Total spent</p>
        <p className="tile-value">{formatMoney(totals.moneyOutCents, WHOLE)}</p>
        <p className="tile-note">Bills + credit cards</p>
      </div>
      <div className="tile">
        <p className="tile-label">Savings rate</p>
        <p className="tile-value">
          {totals.savingsRatePct === null ? '–' : `${totals.savingsRatePct}%`}
        </p>
        <p className="tile-note">of money in kept</p>
      </div>
      <div className="tile">
        <p className="tile-label">Investment income</p>
        <p className="tile-value">{formatMoney(totals.investmentCents, WHOLE)}</p>
        {up !== null && <p className="tile-growth">{up}</p>}
        {moved !== null && (
          <p className="tile-note">
            {`${formatMoney(totals.investmentMovedCents, WHOLE)} (${moved}%) moved to checking counts as money in`}
          </p>
        )}
      </div>
    </section>
  );
}
