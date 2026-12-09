import {
  addMonths,
  applyFromLabels,
  formatMoney,
  INCOME_TYPES,
  monthLabel,
  savedSplitsText,
  SPLIT_PRESETS,
  SPLIT_TYPE_LABELS,
  splitError,
  splitSetFor,
  type ApplyFrom,
  type SplitSet,
} from '@withinmeans/domain';
import { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage, GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import { useNoteMovesChanged } from '../shell/movesCard';
import { BucketLegend, SplitCard } from './allocation/SplitCard';
import { SplitHistory } from './allocation/SplitHistory';
import type { AllocationClient, AllocationData } from './allocation/types';
import { EmptyPreview } from './EmptyPreview';

const RELOAD_ERROR = 'Saved, but this page couldn’t refresh. Reload it before trying again.';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: AllocationData };

/** What the editors start with: the latest saved splits, or Balanced when there are none. */
function startingDraft(data: AllocationData): SplitSet {
  return (
    splitSetFor(data.settings, addMonths(data.currentYm, 1)) ??
    (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits
  );
}

/** Spec §6.7: Allocation settings. */
export function AllocationPage({ client }: { client: AllocationClient }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    client.allocationPage.query().then(
      (data) => !cancelled && setLoad({ kind: 'ready', data }),
      () => !cancelled && setLoad({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  const reload = useCallback(async () => {
    setLoad({ kind: 'ready', data: await client.allocationPage.query() });
  }, [client]);

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <p className="page-kicker">Settings</p>
          <h1>Where your investment income goes</h1>
          <p>
            Set a split for each kind of income. Every month, Within Means turns these splits into a
            checklist of money moves.
          </p>
        </div>
      </header>
      {load.kind === 'loading' && <p role="status">Loading…</p>}
      {load.kind === 'error' && <p role="alert">{GENERIC_ERROR}</p>}
      {load.kind === 'ready' && <Allocation data={load.data} client={client} reload={reload} />}
    </main>
  );
}

function Allocation({
  data,
  client,
  reload,
}: {
  data: AllocationData;
  client: AllocationClient;
  reload: () => Promise<void>;
}) {
  const can = useCan();
  const noteMovesChanged = useNoteMovesChanged();
  const [draft, setDraft] = useState<SplitSet>(() => startingDraft(data));
  const [applyFrom, setApplyFrom] = useState<ApplyFrom>('next');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Saved, but what is shown is from before: another save could skip "Apply from". */
  const [stale, setStale] = useState(false);
  const first = data.settings.length === 0;

  if (first && !can.write) {
    return (
      <>
        <div className="card empty-main">
          <span className="empty-icon" aria-hidden="true">
            %
          </span>
          <h2>No splits yet</h2>
          <p>No splits yet. The owner or a full member will set them up.</p>
        </div>
        <EmptyPreview
          plain
          tiles={INCOME_TYPES.map((type) => ({
            label: SPLIT_TYPE_LABELS[type],
            value: formatMoney(0),
          }))}
        />
      </>
    );
  }

  const addsUp = INCOME_TYPES.every((type) => splitError(draft[type]) === undefined);
  const labels = applyFromLabels(data.currentYm);

  const save = async () => {
    setSaving(true);
    setSaved(null);
    setProblem(null);
    // The first splits cover the months tracked so far, whatever "apply from" says.
    const from: ApplyFrom = first ? 'this' : applyFrom;
    try {
      await client.saveSplits.mutate({ applyFrom: from, splits: draft });
    } catch (error) {
      setProblem(apiErrorMessage(error));
      setSaving(false);
      return;
    }
    noteMovesChanged();
    setSaved(first ? 'Saved. These are your splits.' : savedSplitsText(data.currentYm, from));
    try {
      await reload();
    } catch {
      setProblem(RELOAD_ERROR);
      setStale(true);
    }
    setSaving(false);
  };

  return (
    <div className="allocation">
      {first && (
        <p className="allocation-first">
          {`No splits yet. The Balanced preset is filled in: adjust it and save. It applies from ${monthLabel(data.startYm)}.`}
        </p>
      )}
      {can.write && (
        <div className="allocation-save">
          {addsUp && (
            <span className="allocation-ok">
              <span aria-hidden="true">✓ </span>
              <span>All splits add up</span>
            </span>
          )}
          {!first && (
            <label>
              Apply from
              <select value={applyFrom} onChange={(e) => setApplyFrom(e.target.value as ApplyFrom)}>
                <option value="next">{labels.next}</option>
                <option value="this">{labels.this}</option>
              </select>
            </label>
          )}
          <button
            type="button"
            className="button"
            disabled={saving || stale || !addsUp}
            onClick={() => void save()}
          >
            Save splits
          </button>
        </div>
      )}
      {saved !== null && <p role="status">{saved}</p>}
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      <BucketLegend />
      <div className="split-cards">
        {INCOME_TYPES.map((type) => (
          <SplitCard
            key={type}
            type={type}
            split={draft[type]}
            currentYm={data.currentYm}
            incomeCents={data.income[type]}
            changeable={can.write}
            onChange={(split) => {
              setSaved(null);
              setDraft((now) => ({ ...now, [type]: split }));
            }}
          />
        ))}
      </div>
      {!first && <SplitHistory settings={data.settings} currentYm={data.currentYm} />}
    </div>
  );
}
