import {
  BUCKET_LABELS,
  BUCKETS,
  formatMoney,
  monthName,
  SPLIT_TYPE_LABELS,
  splitAmounts,
  splitError,
  splitRemainderText,
  type Bucket,
  type IncomeType,
  type Split,
} from '@withinmeans/domain';
import { useId } from 'react';

const BUCKET_CAPTIONS: Record<Bucket, string> = {
  savings: 'Your savings',
  checking: 'Everyday checking',
  reinvest_weekly: 'Brokerage · weekly basket',
  reinvest_monthly: 'Brokerage · monthly basket',
  reinvest_quarterly: 'Brokerage · quarterly basket',
};

/** What the four colours stand for. */
export function BucketLegend() {
  return (
    <ul className="bucket-legend" aria-label="Your buckets">
      {BUCKETS.map((bucket) => (
        <li key={bucket}>
          <span className={`bucket-swatch bucket-${bucket}`} aria-hidden="true" />
          <span>
            <strong>{BUCKET_LABELS[bucket]}</strong>
            <small>{BUCKET_CAPTIONS[bucket]}</small>
          </span>
        </li>
      ))}
    </ul>
  );
}

export interface SplitCardProps {
  type: IncomeType;
  split: Split;
  currentYm: string;
  /** This month's income of the type, for the preview. */
  incomeCents: number;
  changeable: boolean;
  onChange: (split: Split) => void;
}

/** Spec §6.7: one income type's four sliders and number boxes, with the remainder shown live. */
export function SplitCard(props: SplitCardProps) {
  const { type, split, currentYm, incomeCents, changeable, onChange } = props;
  const id = useId();
  const amounts = splitAmounts(incomeCents, split);
  const valid = splitError(split) === undefined;
  const set = (bucket: Bucket, text: string) => {
    // An empty box counts as nothing.
    const pct = Math.min(Math.max(Math.trunc(Number(text)), 0), 100);
    onChange({ ...split, [bucket]: pct });
  };
  return (
    <section className="card split-card" aria-label={`${SPLIT_TYPE_LABELS[type]} split`}>
      <div className="card-head">
        <div>
          <h2>
            <span className={`bucket-swatch income-${type}`} aria-hidden="true" />
            {SPLIT_TYPE_LABELS[type]}
          </h2>
          <small>{`Preview with ${monthName(currentYm)}’s ${formatMoney(incomeCents)}`}</small>
        </div>
        <span className={`split-total ${valid ? 'split-total-ok' : 'split-total-off'}`}>
          {splitRemainderText(split)}
        </span>
      </div>
      <div className="split-bar" aria-hidden="true">
        {BUCKETS.map((bucket) => (
          <span key={bucket} className={`bucket-${bucket}`} style={{ flexGrow: split[bucket] }} />
        ))}
      </div>
      {BUCKETS.map((bucket) => (
        <div key={bucket} className="split-row">
          <div className="split-row-head">
            <label htmlFor={`${id}-${bucket}`}>{BUCKET_LABELS[bucket]}</label>
            <span>
              {changeable ? (
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  step={1}
                  aria-label={`${BUCKET_LABELS[bucket]} percent`}
                  value={String(split[bucket])}
                  onChange={(e) => set(bucket, e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                />
              ) : (
                <strong>{split[bucket]}</strong>
              )}
              <strong>%</strong>
              <span className="split-amount">{` · ${formatMoney(amounts[bucket])}`}</span>
            </span>
          </div>
          {changeable && (
            <input
              id={`${id}-${bucket}`}
              type="range"
              className={`split-slider split-slider-${bucket}`}
              min={0}
              max={100}
              step={1}
              value={split[bucket]}
              onChange={(e) => set(bucket, e.target.value)}
            />
          )}
        </div>
      ))}
    </section>
  );
}
