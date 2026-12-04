import { formatMoney } from '@withinmeans/domain';
import { useId } from 'react';

const PREVIEW = ['Options premiums', 'Weekly & daily dividends', 'Monthly dividends'] as const;

/** Spec §6.14: the page before any holding or investment income exists. */
export function EmptyIncome({
  changeable,
  onLog,
  onHoldings,
}: {
  changeable: boolean;
  onLog: () => void;
  onHoldings: () => void;
}) {
  const id = useId();
  return (
    <>
      <section className="card empty-main" aria-labelledby={`${id}-title`}>
        <span className="empty-icon" aria-hidden="true">
          ↗
        </span>
        <h2 id={`${id}-title`}>No investment income yet</h2>
        <p>
          {changeable
            ? 'Log a premium or a dividend, and each week turns into a checklist of money moves.'
            : 'The owner or a full member will log the investment income.'}
        </p>
        {changeable && (
          <div className="form-actions">
            <button type="button" className="button" onClick={onLog}>
              Log an options premium
            </button>
            <button type="button" className="button button-quiet" onClick={onHoldings}>
              Add your holdings
            </button>
          </div>
        )}
      </section>
      <section className="empty-preview" aria-label="What you’ll see here">
        {PREVIEW.map((label) => (
          <div key={label} className="tile">
            <p className="tile-label">{label}</p>
            <p className="tile-value">{formatMoney(0)}</p>
          </div>
        ))}
      </section>
    </>
  );
}
