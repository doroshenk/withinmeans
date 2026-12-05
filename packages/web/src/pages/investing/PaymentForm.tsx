import { dividendDateError, newPaymentDate, type IncomeData } from '@withinmeans/domain';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { positiveCents } from './amounts';
import { Field } from './Field';
import type { NewDividendInput } from './types';

/** Spec §6.6: the single-payment mode, a date and an amount. */
export function PaymentForm({
  data,
  tickers,
  saving,
  focusSignal,
  onProblem,
  onSave,
  destination,
}: {
  data: IncomeData;
  /** The tickers that pay this tab's way; at least one. */
  tickers: string[];
  saving: boolean;
  /** Counts the presses of "+ Log income". */
  focusSignal: number;
  onProblem: (problem: string | null) => void;
  /** Resolves true once saved. */
  onSave: (input: NewDividendInput) => Promise<boolean>;
  /** Says where the entry will go. */
  destination?: (date: string, ticker: string) => ReactNode;
}) {
  const id = useId();
  const select = useRef<HTMLSelectElement>(null);
  const [chosen, setChosen] = useState('');
  const [date, setDate] = useState(() => newPaymentDate(data));
  const [amount, setAmount] = useState('');
  const ticker = tickers.includes(chosen) ? chosen : (tickers[0] ?? '');

  useEffect(() => {
    if (focusSignal > 0) select.current?.focus();
  }, [focusSignal]);

  const submit = async () => {
    const amountCents = positiveCents(amount);
    const problem =
      (date === '' ? 'Pick the date it paid.' : dividendDateError(date, data.today)) ??
      (amountCents === undefined ? 'Enter the amount paid.' : undefined);
    onProblem(problem ?? null);
    if (problem !== undefined || amountCents === undefined) return;
    if (await onSave({ ticker, date, amountCents })) setAmount('');
  };

  return (
    <form
      className="income-form"
      aria-label="Log a payment"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="income-fields">
        <div className="field">
          <label htmlFor={`${id}-ticker`}>Ticker</label>
          <select
            ref={select}
            id={`${id}-ticker`}
            value={ticker}
            onChange={(e) => setChosen(e.target.value)}
          >
            {tickers.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <Field label="Date" type="date" max={data.today} value={date} onValue={setDate} />
        <Field label="Amount" inputMode="decimal" value={amount} onValue={setAmount} />
      </div>
      {destination?.(date, ticker)}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          Save payment
        </button>
      </div>
    </form>
  );
}
