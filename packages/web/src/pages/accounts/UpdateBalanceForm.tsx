import { balanceDraftError, lastBalanceText, parseDollars } from '@withinmeans/domain';
import { useId, useState, type ReactNode } from 'react';
import { Field } from '../investing/Field';
import type { BalanceAccount, UpdateBalanceInput } from './types';

/**
 * Spec §5.8, design/Accounts.png "Update a balance": what the bank app shows now. P4-03 adds the
 * comparison with the expected balance.
 */
export function UpdateBalanceForm({
  accounts,
  today,
  saving,
  onProblem,
  onSave,
  destination,
}: {
  /** At least one. */
  accounts: BalanceAccount[];
  /** "YYYY-MM-DD" */
  today: string;
  saving: boolean;
  /** Shows the draft's problem; null clears it. */
  onProblem: (problem: string | null) => void;
  /** Resolves true once saved. */
  onSave: (input: UpdateBalanceInput, account: BalanceAccount) => Promise<boolean>;
  /** Says where the entry will go. */
  destination?: (date: string) => ReactNode;
}) {
  const id = useId();
  const [chosen, setChosen] = useState('');
  const [balance, setBalance] = useState('');
  const [date, setDate] = useState(today);
  const account = accounts.find((a) => a.id === chosen) ?? accounts[0];

  const submit = async () => {
    const draft = { accountId: account?.id ?? '', balanceText: balance, date };
    const problem = balanceDraftError(draft, today, account?.balanceDate ?? null);
    onProblem(problem ?? null);
    const balanceCents = parseDollars(balance);
    if (problem !== undefined || account === undefined || balanceCents === undefined) return;
    if (await onSave({ accountId: account.id, date, balanceCents }, account)) setBalance('');
  };

  return (
    <form
      className="income-form"
      aria-label="Update a balance"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="income-fields">
        <div className="field">
          <label htmlFor={`${id}-account`}>Account</label>
          <select
            id={`${id}-account`}
            value={account?.id ?? ''}
            onChange={(e) => {
              onProblem(null);
              setChosen(e.target.value);
            }}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <Field
          label="Balance in the bank app"
          inputMode="decimal"
          value={balance}
          onValue={setBalance}
        />
        <Field label="As of" type="date" max={today} value={date} onValue={setDate} />
      </div>
      <p className="help">
        {lastBalanceText(account?.balanceCents ?? null, account?.balanceDate ?? null)}
      </p>
      {destination?.(date)}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          Save balance
        </button>
      </div>
    </form>
  );
}
