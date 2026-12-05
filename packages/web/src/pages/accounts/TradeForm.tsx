import {
  MAX_SHARE_PRICE_CENTS,
  dollarText,
  parseDollars,
  parseShares,
  sharesText,
  tradeDraftError,
  tradePreview,
  tradePreviewText,
} from '@withinmeans/domain';
import { useId, useState, type ReactNode } from 'react';
import type { HoldingView, TradeInput } from './types';

export interface TradeFormProps {
  holdings: HoldingView[];
  /** Brokerage cash now. */
  cashCents: number;
  /** "YYYY-MM-DD" */
  today: string;
  saving: boolean;
  problem: string | null;
  /** Shows the draft's problem; null clears it. */
  onProblem: (problem: string | null) => void;
  /** Resolves true once saved. */
  onSave: (input: TradeInput) => Promise<boolean>;
  /** Says where the entry will go. */
  destination?: (date: string) => ReactNode;
}

/** Spec §5.8, design/Accounts.png: records a buy or sell, which changes shares and cash. */
export function TradeForm({
  holdings,
  cashCents,
  today,
  saving,
  problem,
  onProblem,
  onSave,
  destination,
}: TradeFormProps) {
  const id = useId();
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [ticker, setTicker] = useState('');
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(today);
  const [updatePrice, setUpdatePrice] = useState(true);

  const holding = holdings.find((h) => h.ticker === ticker);
  const sharesMicro = parseShares(shares);
  const priceCents = parseDollars(price);
  const input =
    holding !== undefined &&
    sharesMicro !== undefined &&
    sharesMicro > 0 &&
    priceCents !== undefined &&
    priceCents > 0 &&
    priceCents <= MAX_SHARE_PRICE_CENTS
      ? { ticker, side, sharesMicro, priceCents, ownedMicro: holding.sharesMicro, cashCents }
      : null;
  const preview = input === null ? null : tradePreview(input);
  const previewText =
    input !== null && preview !== null && preview.error === null
      ? tradePreviewText(input, preview)
      : null;
  // With shares and a price, the only error left is selling more than is owned.
  const alert = problem ?? preview?.error ?? preview?.warning ?? null;

  const choose = (next: string) => {
    setTicker(next);
    const chosen = holdings.find((h) => h.ticker === next);
    if (chosen !== undefined) setPrice(dollarText(chosen.priceCents));
    onProblem(null);
  };

  const submit = async () => {
    const error = tradeDraftError({ ticker, sharesText: shares, priceText: price, date });
    const blocked = error ?? preview?.error ?? undefined;
    onProblem(blocked ?? null);
    if (blocked !== undefined || sharesMicro === undefined || priceCents === undefined) return;
    const saved = await onSave({
      ticker,
      side,
      date,
      sharesMicro,
      priceCents,
      updatePrice,
    });
    if (saved) setShares('');
  };

  return (
    <form
      className="trade-form"
      aria-label="Record a buy or sell"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card-head">
        <h3>Record a buy or sell</h3>
        <fieldset className="bill-paid-choice" aria-label="Buy or sell">
          {(['buy', 'sell'] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name={`${id}-side`}
                checked={side === value}
                onChange={() => setSide(value)}
              />
              {value === 'buy' ? 'Buy' : 'Sell'}
            </label>
          ))}
        </fieldset>
      </div>
      {alert !== null && (
        <p role="alert" className="error">
          {alert}
        </p>
      )}
      <div className="bill-entry-fields">
        <div className="field">
          <label htmlFor={`${id}-ticker`}>Ticker</label>
          <select id={`${id}-ticker`} value={ticker} onChange={(e) => choose(e.target.value)}>
            <option value="">Pick a ticker</option>
            {holdings.map((h) => (
              <option key={h.id} value={h.ticker}>
                {`${h.ticker} · ${sharesText(h.sharesMicro)} shares`}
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
          <label htmlFor={`${id}-price`}>Price per share</label>
          <input
            id={`${id}-price`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-date`}>Date</label>
          <input
            id={`${id}-date`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>
      <label className="card-already-paid">
        <input
          type="checkbox"
          checked={updatePrice}
          onChange={(e) => setUpdatePrice(e.target.checked)}
        />
        Also use this as the ticker’s current price
      </label>
      {previewText !== null && <p className="card-counts">{previewText}</p>}
      {destination?.(date)}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          Save trade
        </button>
      </div>
    </form>
  );
}
