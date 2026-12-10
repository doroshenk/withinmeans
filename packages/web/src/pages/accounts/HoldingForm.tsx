import {
  parseDollars,
  parseShares,
  HOLDING_PAY_FREQUENCIES,
  HOLDING_PAY_LABELS,
  type HoldingPayFrequency,
  tickerError,
  MAX_SHARE_PRICE_CENTS,
  normalizeTicker,
  TICKER_MAX_LENGTH,
} from '@withinmeans/domain';
import { useId, useState } from 'react';
import type { NewHoldingInput } from './types';

export const SHARES_PROBLEM = 'Enter the number of shares (up to 6 decimals).';
export const PRICE_PROBLEM = 'Enter the price as a dollar amount, like 7.80.';

export interface HoldingFormProps {
  saving: boolean;
  problem: string | null;
  /** Shows the draft's problem; null clears it. */
  onProblem: (problem: string | null) => void;
  /** Resolves true once saved. */
  onSave: (input: NewHoldingInput) => Promise<boolean>;
}

/** Spec §3 step 7: a holding's ticker, how it pays, its shares and its current price. */
export function HoldingForm({ saving, problem, onProblem, onSave }: HoldingFormProps) {
  const id = useId();
  const [ticker, setTicker] = useState('');
  const [pays, setPays] = useState<HoldingPayFrequency>('weekly');
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');

  const submit = async () => {
    const sharesMicro = parseShares(shares);
    const priceCents = parseDollars(price);
    let priceError: string | undefined;
    if (priceCents === undefined || priceCents < 0) priceError = PRICE_PROBLEM;
    else if (priceCents > MAX_SHARE_PRICE_CENTS)
      priceError = 'Enter a price of $1,000,000 or less.';
    const error =
      tickerError(ticker) ?? (sharesMicro === undefined ? SHARES_PROBLEM : undefined) ?? priceError;
    onProblem(error ?? null);
    if (error !== undefined || sharesMicro === undefined || priceCents === undefined) return;
    const saved = await onSave({
      ticker: normalizeTicker(ticker) ?? ticker,
      payFrequency: pays,
      sharesMicro,
      priceCents,
    });
    if (saved) {
      setTicker('');
      setShares('');
      setPrice('');
    }
  };

  return (
    <form
      className="holding-add"
      aria-label="Add a holding"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      <div className="bill-entry-fields">
        <div className="field">
          <label htmlFor={`${id}-ticker`}>Ticker</label>
          <input
            id={`${id}-ticker`}
            type="text"
            placeholder="e.g. JEPQ"
            autoComplete="off"
            maxLength={TICKER_MAX_LENGTH}
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-pays`}>Pays</label>
          <select
            id={`${id}-pays`}
            value={pays}
            onChange={(e) => setPays(e.target.value as HoldingPayFrequency)}
          >
            {HOLDING_PAY_FREQUENCIES.map((frequency) => (
              <option key={frequency} value={frequency}>
                {HOLDING_PAY_LABELS[frequency]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-shares`}>Shares</label>
          <input
            id={`${id}-shares`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={shares}
            onChange={(e) => setShares(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-price`}>Current price</label>
          <input
            id={`${id}-price`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </div>
      </div>
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          Add holding
        </button>
      </div>
    </form>
  );
}
