import {
  balanceDraftError,
  formatMoney,
  formatShortDate,
  gapChoice,
  gapText,
  lastBalanceText,
  parseDollars,
  reconcile,
  subCents,
} from '@withinmeans/domain';
import { useId, useState, type ReactNode } from 'react';
import { Field } from '../investing/Field';
import type { BalanceAccount, UpdateBalanceInput } from './types';

/**
 * Spec §5.8, design/Accounts.png "Update a balance": what the bank app shows now, compared with
 * the expected balance. A difference can be logged or simply accepted.
 */
export function UpdateBalanceForm({
  accounts,
  categories,
  today,
  saving,
  onProblem,
  onSave,
  destination,
  initialAccountId,
  cancelable = false,
  onCancel,
}: {
  /** At least one. */
  accounts: BalanceAccount[];
  /** For the one-time bill a gap can be logged as. */
  categories: { id: string; name: string }[];
  /** "YYYY-MM-DD" */
  today: string;
  saving: boolean;
  /** Shows the draft's problem; null clears it. */
  onProblem: (problem: string | null) => void;
  /** Resolves true once saved. */
  onSave: (input: UpdateBalanceInput, account: BalanceAccount) => Promise<boolean>;
  /** Says where the entry will go. */
  destination?: (date: string) => ReactNode;
  /** Picked from elsewhere on the page: starts on it, ready to type. */
  initialAccountId?: string;
  cancelable?: boolean;
  /** Also closes whatever holds the form. */
  onCancel?: () => void;
}) {
  const id = useId();
  const [chosen, setChosen] = useState(initialAccountId ?? '');
  const [balance, setBalance] = useState('');
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState('');
  const account = accounts.find((a) => a.id === chosen) ?? accounts[0];
  const categoryId = categories.find((c) => c.id === category)?.id ?? categories[0]?.id;

  // Only today's balance can be compared: what was logged runs up to now.
  const entered = parseDollars(balance);
  const lastCents = account?.balanceCents ?? null;
  const sinceCents = account?.sinceCents ?? null;
  const compared =
    entered !== undefined && lastCents !== null && sinceCents !== null && date === today
      ? { lastCents, sinceCents, ...reconcile({ lastCents, sinceCents, enteredCents: entered }) }
      : null;
  const gapCents = compared?.gapCents ?? 0;
  const choice = gapChoice(gapCents, account?.isPrimaryChecking ?? false);
  const gapSize = formatMoney(gapCents < 0 ? subCents(0, gapCents) : gapCents);

  const submit = async (logIt: boolean) => {
    const draft = { accountId: account?.id ?? '', balanceText: balance, date };
    const problem = balanceDraftError(draft, today, account?.balanceDate ?? null);
    onProblem(problem ?? null);
    if (problem !== undefined || account === undefined || entered === undefined) return;
    const log = logIt
      ? { gapCents, ...(choice === 'bill' && categoryId !== undefined && { categoryId }) }
      : undefined;
    const input = { accountId: account.id, date, balanceCents: entered, ...(log && { log }) };
    if (await onSave(input, account)) setBalance('');
  };

  return (
    <form
      className="income-form"
      aria-label="Update a balance"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit(false);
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
          autoFocus={initialAccountId !== undefined}
          value={balance}
          onValue={setBalance}
        />
        <Field label="As of" type="date" max={today} value={date} onValue={setDate} />
      </div>
      <p className="help">
        {lastBalanceText(account?.balanceCents ?? null, account?.balanceDate ?? null)}
      </p>
      {compared !== null && account !== undefined && (
        <div className="reconcile" role="group" aria-label="Compared with what you logged">
          <dl>
            <div>
              <dt>Last entered ({formatShortDate(account.balanceDate ?? today)})</dt>
              <dd>{formatMoney(compared.lastCents)}</dd>
            </div>
            <div>
              <dt>Logged since then</dt>
              <dd>{formatMoney(compared.sinceCents)}</dd>
            </div>
            <div>
              <dt>Expected now</dt>
              <dd>{formatMoney(compared.expectedCents)}</dd>
            </div>
            <div className={gapCents === 0 ? undefined : 'reconcile-gap'}>
              <dt>Difference</dt>
              <dd>{formatMoney(gapCents)}</dd>
            </div>
          </dl>
          {gapCents !== 0 && <p className="help">{gapText(account.name, gapCents)}</p>}
        </div>
      )}
      {choice === 'bill' && categoryId !== undefined && (
        <div className="field reconcile-category">
          <label htmlFor={`${id}-category`}>Bill category</label>
          <select
            id={`${id}-category`}
            value={categoryId}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {destination?.(date)}
      <div className="form-actions">
        {cancelable && balance !== '' && (
          <button
            type="button"
            className="button button-quiet"
            onClick={() => {
              onProblem(null);
              setBalance('');
              setDate(today);
              onCancel?.();
            }}
          >
            Cancel
          </button>
        )}
        {gapCents === 0 ? (
          <button type="submit" className="button" disabled={saving}>
            Save balance
          </button>
        ) : (
          <>
            {(choice === 'income' || (choice === 'bill' && categoryId !== undefined)) && (
              <button
                type="button"
                className="button"
                disabled={saving}
                onClick={() => void submit(true)}
              >
                Log {gapSize} as {choice === 'bill' ? 'a one-time bill' : 'one-time income'}
              </button>
            )}
            <button type="submit" className="button button-quiet" disabled={saving}>
              Just update the balance
            </button>
          </>
        )}
      </div>
    </form>
  );
}
