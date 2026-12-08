import {
  nextYearSteps,
  type CategoryLine,
  type Cents,
  type NextYearStep,
  type YearReview,
} from '@withinmeans/domain';
import { useCan } from '../../permissions';
import type { Route } from '../../shell/Shell';
import { changeText, whole } from './format';

function lineColor({ key, colorIndex }: CategoryLine): string {
  if (colorIndex !== null) return `var(--color-category-${colorIndex + 1})`;
  return key === 'one-time' ? 'var(--color-expense)' : 'var(--color-checking-bucket)';
}

const changeClass = (bad: boolean) => (bad ? 'review-change review-change-bad' : 'review-change');

/** Spec §5.12 "Spending by category". */
export function Spending({ review }: { review: YearReview }) {
  const { totalCents, rows } = review.spending;
  const against = review.comparedWith;
  return (
    <section className="card" aria-label="Where the money went">
      <div className="card-head">
        <div>
          <h2>Where the money went</h2>
          <p className="help">
            Recurring bills, one-time bills and card payments
            {against !== null && ` · change vs ${against}`}
          </p>
        </div>
        <p className="review-total">{whole(totalCents)}</p>
      </div>
      <table className="review-table">
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col" className="review-bar-cell" aria-label="Against the largest" />
            <th scope="col">Total</th>
            <th scope="col">Share</th>
            {against !== null && <th scope="col">{`vs ${against}`}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>
                <span className="key" style={{ background: lineColor(row) }} /> {row.name}
              </td>
              <td className="review-bar-cell">
                <span className="review-track">
                  <span style={{ width: `${row.barPct}%`, background: lineColor(row) }} />
                </span>
              </td>
              <td>
                <strong>{whole(row.cents)}</strong>
              </td>
              <td>{row.sharePct === null ? '–' : `${row.sharePct}%`}</td>
              {against !== null && row.change !== null && (
                <td className={changeClass(row.change.cents > 0)}>{changeText(row.change)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const moved = (cents: Cents) =>
  cents === 0 ? 'No change' : `${cents < 0 ? '↓' : '↑'} ${whole(Math.abs(cents))}`;

/** Less owed is the good direction, so it points up. */
function owedChange(lessCents: Cents): string {
  if (lessCents === 0) return 'No change';
  return lessCents < 0 ? `↓ ${whole(-lessCents)} more owed` : `↑ ${whole(lessCents)} less owed`;
}

/** Spec §5.12 "Balances": January 1 against December 31, or today while the year runs. */
export function Balances({ review }: { review: YearReview }) {
  const { rows, owed, overall } = review.balances;
  return (
    <section className="card" aria-label="Your balances">
      <div className="card-head">
        <div>
          <h2>Your balances, start to finish</h2>
          <p className="help">{review.preview ? 'January 1 → today' : 'January 1 → December 31'}</p>
        </div>
        {overall !== null && (
          <p className={changeClass(overall.changeCents < 0)}>
            {`Overall ${moved(overall.changeCents)} · ${whole(overall.startCents)} → ${whole(overall.endCents)}`}
          </p>
        )}
      </div>
      {rows.length === 0 && owed === null ? (
        <p className="help">Balances entered on the Accounts page show here.</p>
      ) : (
        <div className="review-boxes">
          {rows.map((row, i) => (
            // Two accounts may share a name.
            <div key={i} className="review-box">
              <p>{row.name}</p>
              <p className="help">
                {row.startCents === null ? 'Nothing on January 1' : `${whole(row.startCents)} →`}
              </p>
              <p className="review-box-value">
                {row.endCents === null ? '–' : whole(row.endCents)}
              </p>
              {row.changeCents !== null && (
                <p className={changeClass(row.changeCents < 0)}>{moved(row.changeCents)}</p>
              )}
            </div>
          ))}
          {owed !== null && (
            <div className="review-box review-box-owed">
              <p>Credit cards owed</p>
              <p className="help">
                {owed.startCents === null
                  ? 'Not entered for December'
                  : `${whole(-owed.startCents)} →`}
              </p>
              <p className="review-box-value">{whole(-owed.endCents)}</p>
              {owed.lessCents !== null && (
                <p className={changeClass(owed.lessCents < 0)}>{owedChange(owed.lessCents)}</p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const ACTIONS: Record<NextYearStep['key'], { label: string; route: Route }> = {
  splits: { label: 'Open splits', route: 'allocation' },
  estimates: { label: 'Review bills', route: 'recurring' },
  'one-time': { label: 'Add a savings bill', route: 'recurring' },
  start: { label: 'Start the new year', route: 'start-month' },
};

/** Spec §5.12 "Getting ready for next year". */
export function NextYear({
  review,
  today,
  canStart,
  onNavigate,
}: {
  review: YearReview;
  today: string;
  /** January of next year is the month the member may start now. */
  canStart: boolean;
  onNavigate: (route: Route) => void;
}) {
  const can = useCan();
  const steps = nextYearSteps(review, today, canStart);
  if (steps.length === 0) return null;
  const title = `Getting ready for ${review.year + 1}`;
  const offered = (key: NextYearStep['key']) =>
    (key !== 'one-time' || can.write) && (key !== 'start' || canStart);
  return (
    <section className="review-next" aria-label={title}>
      <h2>{title}</h2>
      <p className="help">{`Based on how ${review.year} went`}</p>
      <ol>
        {steps.map((step) => (
          <li key={step.key}>
            <div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </div>
            {offered(step.key) && (
              <button
                type="button"
                className="button button-quiet"
                onClick={() => onNavigate(ACTIONS[step.key].route)}
              >
                {ACTIONS[step.key].label}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
