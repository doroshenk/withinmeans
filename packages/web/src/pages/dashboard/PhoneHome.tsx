import {
  formatMoney,
  formatShortDate,
  phoneVerdict,
  type DashboardMonthView,
} from '@withinmeans/domain';

const WHOLE = { whole: true };

/** The phone Home's heading: today and who is signed in. */
export function PhoneGreeting({ today, name }: { today: string; name: string | undefined }) {
  return (
    <header className="home-head">
      <p>{formatShortDate(today)}</p>
      <h1>{name === undefined ? 'Hi there' : `Hi, ${name}`}</h1>
    </header>
  );
}

/** Spec §6.15: this month's verdict, with in, out, kept and how much is spent. */
export function MonthVerdictCard({ month }: { month: DashboardMonthView }) {
  const { label, headline, barPct } = phoneVerdict(month);
  const figures: [string, number][] = [
    ['In', month.moneyInCents],
    ['Out', month.moneyOutCents],
    ['Kept', month.netCents],
  ];
  return (
    <section className="home-verdict" aria-label="Month verdict">
      <p className="home-verdict-label">{label}</p>
      <h2>{headline}</h2>
      {barPct !== null && (
        <>
          <div
            className="home-bar"
            role="progressbar"
            aria-label="Spent"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={barPct}
          >
            <span style={{ width: `${barPct}%` }} />
          </div>
          <dl className="home-figures">
            {figures.map(([term, cents]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{formatMoney(cents, WHOLE)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
