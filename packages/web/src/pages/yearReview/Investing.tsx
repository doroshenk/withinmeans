import {
  BUCKET_LABELS,
  coverageText,
  type CoveredAt,
  type IncomeType,
  type YearReview,
} from '@withinmeans/domain';
import { barSize, changeText, whole } from './format';

const TYPE_LABELS: Record<IncomeType, string> = {
  options: 'Options premiums',
  weekly: 'Weekly & daily dividends',
  monthly: 'Monthly dividends',
};

/** Spec §5.12 "Investment income": by type, and where it went by each month's splits. */
export function Investment({ review }: { review: YearReview }) {
  const { totalCents, byType, byBucket } = review.investment;
  const largest = Math.max(0, ...byType.map((t) => t.cents));
  return (
    <section className="card" aria-label="Investment income">
      <div className="card-head">
        <div>
          <h2>Investment income</h2>
          <p className="help">
            Options, weekly &amp; daily, and monthly dividends
            {review.comparedWith !== null && ` · change vs ${review.comparedWith}`}
          </p>
        </div>
        <p className="review-total">{whole(totalCents)}</p>
      </div>
      <div className="review-pair">
        <div>
          <h3>By type</h3>
          <ul className="review-list">
            {byType.map((type) => (
              <li key={type.type}>
                <span>
                  <span className={`key key-${type.type}`} /> <span>{TYPE_LABELS[type.type]}</span>
                </span>
                <span>
                  <strong>{whole(type.cents)}</strong>
                  {type.change !== null && (
                    <span
                      className={
                        type.change.cents < 0 ? 'review-change review-change-bad' : 'review-change'
                      }
                    >
                      {' '}
                      {changeText(type.change)}
                    </span>
                  )}
                </span>
                <span className="review-track">
                  <span
                    className={`bar-${type.type}`}
                    style={{ width: barSize(type.cents, largest) }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Where it went</h3>
          <div className="review-stack" aria-hidden="true">
            {byBucket.map((share) => (
              <span
                key={share.bucket}
                className={`where-${share.bucket}`}
                style={{ flexGrow: share.pct ?? 0 }}
              />
            ))}
          </div>
          <ul className="review-list">
            {byBucket.map((share) => (
              <li key={share.bucket}>
                <span>
                  <span className={`key where-${share.bucket}`} />{' '}
                  <span>{BUCKET_LABELS[share.bucket]}</span>
                </span>
                <span>
                  <strong>{whole(share.cents)}</strong>
                  {share.pct !== null && ` · ${share.pct}%`}
                </span>
              </li>
            ))}
          </ul>
          <p className="help">Uses the splits saved for each month.</p>
        </div>
      </div>
    </section>
  );
}

function CoveredBox({ at }: { at: CoveredAt }) {
  return (
    <div className="review-box">
      <p>{at.name}</p>
      <p className="review-box-value">{at.pct === null ? '–' : `${at.pct}%`}</p>
      <p className="help">{`${at.fullCount} of ${at.count} bills fully covered`}</p>
    </div>
  );
}

/** Spec §5.12 "Bills covered": the first month against the latest, and the trend. */
export function Covered({ review }: { review: YearReview }) {
  const { movedCents, first, latest, trend } = review.covered;
  const largest = Math.max(0, ...trend.map((t) => t.pct ?? 0));
  const names = new Map(review.months.map((m) => [m.ym, m.name]));
  const sentence = coverageText(review);
  return (
    <section className="card" aria-label="Bills covered by investment income">
      <h2>Bills covered by investment income</h2>
      <p className="help">
        Share of recurring bills paid by investment income moved to checking, smallest bill first
      </p>
      <div className="review-boxes">
        <div className="review-box">
          <p>Moved to checking for bills</p>
          <p className="review-box-value">{whole(movedCents)}</p>
          <p className="help">Over the whole year</p>
        </div>
        {first !== null && <CoveredBox at={first} />}
        {latest !== null && latest.ym !== first?.ym && <CoveredBox at={latest} />}
      </div>
      <div className="review-scroll" aria-hidden="true">
        <div className="review-trend">
          {trend.map((month) => {
            const look = month.projected
              ? ' review-bar-projected'
              : month.ym === latest?.ym
                ? ' review-trend-latest'
                : '';
            return (
              <span key={month.ym} className="review-trend-col">
                <span className="review-trend-area">
                  {month.pct !== null && (
                    <>
                      <span className="review-value">{`${month.pct}%`}</span>
                      <span
                        className={`review-trend-bar${look}`}
                        style={{ height: barSize(month.pct, largest) }}
                      />
                    </>
                  )}
                </span>
                <span className="chart-label">{names.get(month.ym)?.slice(0, 1) ?? '·'}</span>
              </span>
            );
          })}
        </div>
      </div>
      <ul className="visually-hidden" aria-label="Bills covered each month">
        {trend.map(
          (month) =>
            month.pct !== null && (
              <li key={month.ym}>
                {`${names.get(month.ym)}: ${month.pct}%${month.projected ? ', projected' : ''}`}
              </li>
            ),
        )}
      </ul>
      {sentence !== null && <p>{sentence}</p>}
    </section>
  );
}
