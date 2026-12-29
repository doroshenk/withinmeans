import {
  addMonths,
  INCOME_TYPES,
  SPLIT_PRESETS,
  SPLIT_TYPE_LABELS,
  splitNumbersText,
  splitSetFor,
  type SplitPresetId,
} from '@withinmeans/domain';
import { useEffect, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import type { AllocationClient, AllocationData } from './allocation/types';

export interface SplitsStepProps {
  client: AllocationClient;
  choice: SplitPresetId;
  onChoice: (choice: SplitPresetId) => void;
  /** True while the presets, or the splits already set, are on screen. */
  onShown: (shown: boolean) => void;
}

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: AllocationData };

const SHORT_TYPE = {
  options: 'Options',
  weekly: 'Weekly & daily',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
} as const;

/**
 * Spec §3 step 8: the starting splits, from a preset. The wizard saves the choice on continue.
 * Splits that already exist are only shown: Allocation settings changes them.
 */
export function SplitsStep({ client, choice, onChoice, onShown }: SplitsStepProps) {
  const can = useCan();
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

  const shown = load.kind === 'ready';
  useEffect(() => {
    onShown(shown);
    return () => onShown(false);
  }, [shown, onShown]);

  if (load.kind === 'loading') return <p role="status">Loading…</p>;
  if (load.kind === 'error') return <p role="alert">{GENERIC_ERROR}</p>;

  const { settings, currentYm } = load.data;
  const current = splitSetFor(settings, addMonths(currentYm, 1));
  if (current !== undefined) {
    return (
      <div className="bills">
        <p>Your splits are set. Change them any time on Allocation settings.</p>
        <ul className="bill-list" aria-label="Your splits">
          {INCOME_TYPES.map((type) => (
            <li key={type} className="bill-row">
              {`${SPLIT_TYPE_LABELS[type]} ${splitNumbersText(current[type])}`}
            </li>
          ))}
        </ul>
        <p className="category-help">
          Numbers are Savings · Checking · Reinvest weekly · Reinvest monthly, in percent.
        </p>
      </div>
    );
  }
  if (!can.write) return <p>No splits yet. The owner or a full member will set them up.</p>;

  return (
    <div className="bills">
      <div className="preset-list" role="radiogroup" aria-label="Starting splits">
        {SPLIT_PRESETS.map((preset) => (
          <label key={preset.id} className="preset">
            <input
              type="radio"
              name="split-preset"
              checked={choice === preset.id}
              onChange={() => onChoice(preset.id)}
            />
            <strong>{preset.label}</strong>
            <span>{preset.description}</span>
            {INCOME_TYPES.map((type) => (
              <small key={type}>
                {`${SHORT_TYPE[type]} ${splitNumbersText(preset.splits[type])}`}
              </small>
            ))}
          </label>
        ))}
      </div>
      <p className="category-help">
        Numbers are Savings · Checking · Reinvest weekly · Reinvest monthly, in percent. Fine-tune
        any time in Allocation settings.
      </p>
    </div>
  );
}
