import { highlightCards, netChipText, type Compared, type YearReview } from '@withinmeans/domain';
import { useState, type ReactNode } from 'react';
import { changeText, whole } from './format';

/** Spec §5.12 "Verdict". */
export function Verdict({ review }: { review: YearReview }) {
  const { verdict, preview, year } = review;
  return (
    <section className="review-verdict" aria-label="Year verdict">
      <div>
        <p className="review-kicker">{preview ? `On track for ${year}` : `Your ${year}`}</p>
        <h2>{verdict.headline}</h2>
        <p>{verdict.text}</p>
      </div>
      <p className="review-kept">
        <span>{preview ? 'On track to keep' : 'Kept'}</span>
        <strong>{whole(verdict.keptCents)}</strong>
        {verdict.keptPct !== null && <span>{`${verdict.keptPct}% of your spending money`}</span>}
      </p>
    </section>
  );
}

function Total({
  tone,
  label,
  total,
  against,
  note,
  moreIsBad = false,
}: {
  tone: 'in' | 'out' | 'options' | 'kept';
  label: string;
  total: Compared;
  against: string | null;
  note: ReactNode;
  moreIsBad?: boolean;
}) {
  const { change } = total;
  const bad = change !== null && (moreIsBad ? change.cents > 0 : change.cents < 0);
  return (
    <div className="tile">
      <p className="tile-label">
        <span className={`key key-${tone}`} /> <span>{label}</span>
      </p>
      <p className="tile-value">{whole(total.cents)}</p>
      {change !== null && (
        <p className={bad ? 'review-change review-change-bad' : 'review-change'}>
          {`${changeText(change)} vs ${against}`}
        </p>
      )}
      <p className="tile-note">{note}</p>
    </div>
  );
}

/** Spec §5.12 "Totals": each against the year before, when there is one. */
export function Totals({ review }: { review: YearReview }) {
  const { totals, comparedWith: against } = review;
  return (
    <section className="tiles" aria-label="Year totals">
      <Total
        tone="in"
        label="Money in"
        total={totals.moneyIn}
        against={against}
        note={`Paychecks & other ${whole(totals.paychecksAndOtherCents)} · moved to checking ${whole(totals.movedCents)}`}
      />
      <Total
        tone="out"
        label="Money out"
        total={totals.moneyOut}
        against={against}
        moreIsBad
        note={`About ${whole(totals.monthlyOutCents)} a month`}
      />
      <Total
        tone="options"
        label="Investment income"
        total={totals.investment}
        against={against}
        note={
          totals.movedPct === null
            ? 'None yet'
            : `${totals.movedPct}% went to checking · the rest saved or reinvested`
        }
      />
      <Total
        tone="kept"
        label="Kept"
        total={totals.kept}
        against={against}
        note={`About ${whole(totals.monthlyKeptCents)} a month`}
      />
    </section>
  );
}

/** Spec §5.12: what was kept each month; clicking a month shows its details. */
export function KeptChart({ review }: { review: YearReview }) {
  const [picked, setPicked] = useState(
    review.highlights.toughest?.ym ?? review.months[review.months.length - 1]?.ym,
  );
  const selected = review.months.find((m) => m.ym === picked);
  const up = Math.max(0, ...review.months.map((m) => m.keptCents));
  const down = Math.max(0, ...review.months.map((m) => -m.keptCents));
  const tallest = Math.max(up, down);
  // Both halves share one scale: a dollar is as tall below the line as above it.
  const pixels = (cents: number) => (tallest === 0 ? 0 : Math.round((cents * 130) / tallest));
  return (
    <section className="card" aria-label="What you kept each month">
      <div className="card-head review-chart-head">
        <div>
          <h2>What you kept each month</h2>
          <p className="help">
            Paychecks, other income and investments moved to checking, minus money out · click a
            month
          </p>
        </div>
        <p className="legend">
          <span className="key key-kept-up" /> Kept money
          <span className="key key-out" /> Spent more than came in
          <span className="key key-projected" /> Projected
        </p>
      </div>
      <div className="review-scroll">
        <div className="review-bars">
          {review.months.map((month) => {
            const over = month.keptCents < 0;
            const bar = `review-bar ${over ? 'review-bar-down' : 'review-bar-up'}${month.projected ? ' review-bar-projected' : ''}`;
            const label = netChipText(month.keptCents).replace('+', '');
            const style = { height: pixels(Math.abs(month.keptCents)) };
            return (
              <button
                key={month.ym}
                type="button"
                className={month.ym === picked ? 'review-col review-col-on' : 'review-col'}
                aria-pressed={month.ym === picked}
                aria-label={`${month.name}: kept ${whole(month.keptCents)}${month.projected ? ', projected' : ''}`}
                onClick={() => setPicked(month.ym)}
              >
                <span className="review-up" style={{ height: pixels(up) + 20 }}>
                  {!over && (
                    <>
                      <span className="review-value">{label}</span>
                      <span className={bar} style={style} />
                    </>
                  )}
                </span>
                <span
                  className="review-down"
                  style={{ height: down === 0 ? 0 : pixels(down) + 20 }}
                >
                  {over && (
                    <>
                      <span className={bar} style={style} />
                      <span className="review-value">{label}</span>
                    </>
                  )}
                </span>
                <span className="chart-label">{month.name.slice(0, 3)}</span>
              </button>
            );
          })}
        </div>
      </div>
      {selected !== undefined && (
        <p className="review-detail" role="status">
          <strong>{`${selected.name} ${review.year}`}</strong>
          <span>{`In ${whole(selected.moneyInCents)}`}</span>
          <span>{`Out ${whole(selected.moneyOutCents)}`}</span>
          <span>{`Kept ${whole(selected.keptCents)}`}</span>
          {selected.note !== null && <span>{selected.note}</span>}
        </p>
      )}
    </section>
  );
}

/** Spec §5.12 "Highlights". */
export function Highlights({ review }: { review: YearReview }) {
  return (
    <section className="tiles" aria-label="Highlights">
      {highlightCards(review).map((card) => (
        <div key={card.key} className={`tile review-highlight review-highlight-${card.tone}`}>
          <p className="tile-label">{card.title}</p>
          <p className="review-highlight-value">{card.value}</p>
          <p>{card.text}</p>
        </div>
      ))}
    </section>
  );
}
