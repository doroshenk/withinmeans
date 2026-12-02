import {
  HOLDING_PAY_LABELS,
  MAX_BROKERAGE_CASH_CENTS,
  dollarText,
  formatMoney,
  parseDollars,
  sharesText,
} from '@withinmeans/domain';
import { useCallback, useEffect, useId, useState } from 'react';
import { GENERIC_ERROR, apiErrorMessage } from '../auth/errors';
import { useCan } from '../permissions';
import { HoldingForm } from './accounts/HoldingForm';
import type { HoldingsClient, HoldingsData, NewHoldingInput } from './accounts/types';

const RELOAD_ERROR = 'Saved, but this page couldn’t refresh. Reload it before trying again.';
const CASH_PROBLEM = 'Enter the cash as a dollar amount, like 154.45.';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: HoldingsData };

/** Spec §3 step 7: holdings (ticker, pay frequency, shares, current price) and brokerage cash. */
export function InvestmentsStep({ client }: { client: HoldingsClient }) {
  const can = useCan();
  const id = useId();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [addProblem, setAddProblem] = useState<string | null>(null);

  const fetchData = useCallback(() => client.holdingsPage.query(), [client]);

  useEffect(() => {
    let cancelled = false;
    fetchData().then(
      (data) => !cancelled && setLoad({ kind: 'ready', data }),
      () => !cancelled && setLoad({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [fetchData]);

  if (load.kind === 'loading') return <p role="status">Loading…</p>;
  if (load.kind === 'error') return <p role="alert">{GENERIC_ERROR}</p>;
  const { data } = load;

  /** Runs one change, then shows what the server now has. */
  const act = async (
    change: () => Promise<unknown>,
    report: (problem: string) => void,
  ): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    setProblem(null);
    setAddProblem(null);
    try {
      await change();
    } catch (error) {
      report(apiErrorMessage(error));
      setSaving(false);
      return false;
    }
    // The change is saved. If this reload fails, keep what is shown.
    try {
      setLoad({ kind: 'ready', data: await fetchData() });
    } catch {
      report(RELOAD_ERROR);
    }
    setSaving(false);
    return true;
  };

  const commitCash = (box: HTMLInputElement) => {
    const cashCents = parseDollars(box.value);
    if (cashCents === undefined || cashCents < 0 || cashCents > MAX_BROKERAGE_CASH_CENTS) {
      setProblem(CASH_PROBLEM);
      box.value = dollarText(data.cashCents);
      return;
    }
    if (cashCents === data.cashCents) return;
    void act(() => client.saveBrokerageCash.mutate({ cashCents }), setProblem);
  };

  return (
    <div className="bills">
      {data.holdings.length === 0 ? (
        <p>
          {can.write
            ? 'No holdings yet. Add each ticker you own, with how it pays, how many shares you hold and its current price.'
            : 'No holdings yet. The owner or a full member will set them up.'}
        </p>
      ) : (
        <ul className="bill-list" aria-label="Holdings">
          {data.holdings.map((holding) => (
            <li key={holding.id} className="bill-row">
              <span className="bill-main">
                <strong>{holding.ticker}</strong>
                <small>
                  {`${HOLDING_PAY_LABELS[holding.payFrequency]} · ${sharesText(holding.sharesMicro)} shares · ${formatMoney(holding.priceCents)}`}
                </small>
              </span>
              {can.write && (
                <button
                  type="button"
                  className="category-delete"
                  aria-label={`Remove ${holding.ticker}`}
                  disabled={saving}
                  onClick={() =>
                    void act(() => client.removeHolding.mutate({ id: holding.id }), setProblem)
                  }
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {can.write && (
        <HoldingForm
          saving={saving}
          problem={addProblem}
          onProblem={setAddProblem}
          onSave={(input: NewHoldingInput) =>
            act(() => client.addHolding.mutate(input), setAddProblem)
          }
        />
      )}

      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      {can.write ? (
        <div className="field">
          <label htmlFor={`${id}-cash`}>Brokerage cash</label>
          <input
            id={`${id}-cash`}
            // A new box when the saved amount changes, so it shows what is saved.
            key={data.cashCents}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={dollarText(data.cashCents)}
            onBlur={(e) => commitCash(e.currentTarget)}
          />
        </div>
      ) : (
        <p>
          Cash <strong>{formatMoney(data.cashCents)}</strong>
        </p>
      )}

      <p className="category-help">
        You type the prices and share counts yourself, and can change them any time on Accounts.
        Never enter an account number.
      </p>
    </div>
  );
}
