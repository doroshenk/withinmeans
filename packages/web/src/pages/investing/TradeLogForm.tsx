import {
  tickerError,
  normalizeTicker,
  OPTION_KINDS,
  type OptionKind,
  optionTermsError,
  TICKER_MAX_LENGTH,
} from '@withinmeans/domain';
import { useId, useState, type ReactNode } from 'react';
import { contractCount, positiveCents } from './amounts';
import { Field } from './Field';
import { TRADE_PROBLEMS } from './tradeProblems';
import type { NewTradeInput } from './types';

/** Spec §6.6 "Log a trade". */
export function TradeLogForm({
  today,
  saving,
  onProblem,
  onSave,
  onCancel,
  destination,
}: {
  today: string;
  saving: boolean;
  onProblem: (problem: string | null) => void;
  onSave: (input: NewTradeInput) => void;
  onCancel: () => void;
  /** Says where the entry will go. */
  destination?: (openDate: string) => ReactNode;
}) {
  const id = useId();
  const [ticker, setTicker] = useState('');
  const [kind, setKind] = useState<OptionKind>('put');
  const [strike, setStrike] = useState('');
  const [expiration, setExpiration] = useState('');
  const [contracts, setContracts] = useState('1');
  const [openDate, setOpenDate] = useState(today);
  const [premium, setPremium] = useState('');

  const submit = () => {
    const strikeCents = positiveCents(strike);
    const premiumCents = positiveCents(premium);
    const count = contractCount(contracts);
    const problem =
      tickerError(ticker) ??
      (strikeCents === undefined ? TRADE_PROBLEMS.strike : undefined) ??
      (expiration === '' ? TRADE_PROBLEMS.expiration : undefined) ??
      (count === undefined ? TRADE_PROBLEMS.contracts : undefined) ??
      (openDate === '' ? TRADE_PROBLEMS.openDate : undefined) ??
      (premiumCents === undefined ? TRADE_PROBLEMS.premium : undefined) ??
      optionTermsError({ openDate, expiration });
    onProblem(problem ?? null);
    if (problem !== undefined || !strikeCents || !premiumCents || !count) return;
    onSave({
      ticker: normalizeTicker(ticker) ?? ticker,
      kind,
      strikeCents,
      expiration,
      contracts: count,
      openDate,
      premiumCents,
    });
  };

  return (
    <form
      className="income-form"
      aria-label="Log a trade"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="income-fields">
        <Field label="Date" type="date" value={openDate} onValue={setOpenDate} />
        <Field label="Ticker" maxLength={TICKER_MAX_LENGTH} value={ticker} onValue={setTicker} />
        <div className="field">
          <label htmlFor={`${id}-kind`}>Put or call</label>
          <select
            id={`${id}-kind`}
            value={kind}
            onChange={(e) => setKind(e.target.value as OptionKind)}
          >
            {OPTION_KINDS.map((k) => (
              <option key={k} value={k}>
                {k === 'put' ? 'Put' : 'Call'}
              </option>
            ))}
          </select>
        </div>
        <Field label="Strike" inputMode="decimal" value={strike} onValue={setStrike} />
        <Field label="Expiration" type="date" value={expiration} onValue={setExpiration} />
        <Field label="Contracts" inputMode="numeric" value={contracts} onValue={setContracts} />
        <Field label="Premium collected" inputMode="decimal" value={premium} onValue={setPremium} />
      </div>
      {destination?.(openDate)}
      <div className="form-actions">
        <button type="button" className="button button-quiet" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button" disabled={saving}>
          Save trade
        </button>
      </div>
    </form>
  );
}
