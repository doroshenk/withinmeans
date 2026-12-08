import {
  BUCKET_LABELS,
  BUCKETS,
  extraPaydayNotes,
  formatMoney,
  formatShortDate,
  INCOME_TYPES,
  monthName,
  SPLIT_TYPE_LABELS,
  type PreviewLine,
  type startPreview,
  type StartMonthData,
} from '@withinmeans/domain';
import { useId } from 'react';

type Preview = ReturnType<typeof startPreview>;

/** Spec §5.11 step 2: each bucket's carry-out and the unpaid card balances. */
export function CarryOver({ data }: { data: StartMonthData }) {
  const id = useId();
  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>What carries over</h2>
      <p className="help">{`Money not moved yet starts ${monthName(data.to)}’s first week.`}</p>
      <dl className="start-list">
        {BUCKETS.map((bucket) => (
          <div key={bucket}>
            <dt>{BUCKET_LABELS[bucket]}</dt>
            <dd>{formatMoney(data.carryOut[bucket])}</dd>
          </div>
        ))}
        <div className="start-total">
          <dt>Total</dt>
          <dd>{formatMoney(data.carryOutCents)}</dd>
        </div>
      </dl>
      <h3>Unpaid card balances</h3>
      {data.cardsCarried.length === 0 ? (
        <p className="help">No card balance carries over.</p>
      ) : (
        <dl className="start-list">
          {data.cardsCarried.map((card) => (
            <div key={card.nickname}>
              <dt>{card.nickname}</dt>
              <dd>{formatMoney(card.cents)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function Lines({ lines, from, empty }: { lines: PreviewLine[]; from: string; empty: string }) {
  if (lines.length === 0) return <p className="help">{empty}</p>;
  return (
    <ul className="start-rows">
      {lines.map((line, i) => (
        <li key={i} className="start-row">
          <div>
            <strong>{line.name}</strong>
            <span className="help">
              {formatShortDate(line.date)}
              {line.moved && ` · Moved from ${from}`}
            </span>
          </div>
          <strong className="start-amount">{formatMoney(line.cents)}</strong>
        </li>
      ))}
    </ul>
  );
}

/** Spec §5.11 step 3: the new month's bills, paychecks and splits. */
export function MonthPreview({
  data,
  preview,
  onSplits,
}: {
  data: StartMonthData;
  preview: Preview;
  onSplits: () => void;
}) {
  const id = useId();
  const from = monthName(data.from);
  const to = monthName(data.to);
  const { splits } = data;
  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{`${to} preview`}</h2>
      <h3>{`Bills · ${formatMoney(preview.billsCents)}`}</h3>
      <Lines lines={preview.bills} from={from} empty="No bills yet." />
      <h3>{`Paychecks · ${formatMoney(preview.paychecksCents)}`}</h3>
      {extraPaydayNotes(data.nextPaychecks).map((note) => (
        <p key={note} className="notice">
          {note}
        </p>
      ))}
      <Lines lines={preview.paychecks} from={from} empty="No paychecks expected." />
      <h3>Where investment income goes</h3>
      {splits === null ? (
        <p className="help">No splits saved yet.</p>
      ) : (
        <dl className="start-list">
          {INCOME_TYPES.map((type) => (
            <div key={type}>
              <dt>{SPLIT_TYPE_LABELS[type]}</dt>
              <dd>
                {BUCKETS.map((bucket) => `${BUCKET_LABELS[bucket]} ${splits[type][bucket]}%`).join(
                  ' · ',
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <button type="button" className="link-button" onClick={onSplits}>
        Change splits
      </button>
    </section>
  );
}
