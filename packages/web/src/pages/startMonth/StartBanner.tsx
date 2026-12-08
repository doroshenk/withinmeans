import { monthName, type MonthToStart } from '@withinmeans/domain';
import { useCan } from '../../permissions';

/** Spec §5.11: on the Dashboard and Bills from the Monday the new month begins, until it starts. */
export function StartBanner({
  toStart,
  onStart,
}: {
  toStart: MonthToStart | null;
  onStart: () => void;
}) {
  const can = useCan();
  if (toStart === null || !can.write) return null;
  return (
    <div className="start-banner">
      <p>
        <strong>{`${monthName(toStart.from)} has ended.`}</strong>{' '}
        {`Wrap it up and start ${monthName(toStart.to)} when you’re ready.`}
      </p>
      <button type="button" className="button" onClick={onStart}>
        {`Start ${monthName(toStart.to)}`}
      </button>
    </div>
  );
}
