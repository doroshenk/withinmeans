import {
  accountDraftError,
  parseDollars,
  formatMoney,
  NAME_MAX_LENGTH,
  SETUP_ACCOUNT_TYPES,
  type SetupAccountType,
  updatedText,
} from '@withinmeans/domain';
import { useId, useState } from 'react';
import { Field } from '../investing/Field';
import { Messages } from '../investing/Messages';
import { useAct } from '../investing/useAct';
import type { AccountsPageCalls, AccountsSummaryData, BalancesData } from './types';
import { FormSheet } from '../../shell/FormSheet';

const TYPE_NAMES: Record<SetupAccountType, string> = {
  checking: 'Checking',
  savings: 'Savings',
  cash: 'Cash',
};

/** design/Accounts.png "Your accounts": each balance and how old it is, and adding an account. */
export function YourAccounts({
  data,
  summary,
  client,
  reload,
  changeable,
  onUpdate,
  addSignal = 0,
}: {
  data: BalancesData;
  summary: AccountsSummaryData;
  client: Pick<AccountsPageCalls, 'addAccount'>;
  reload: () => Promise<void>;
  changeable: boolean;
  onUpdate: (accountId: string) => void;
  /** Goes up each time something else on the page asks for the add form. */
  addSignal?: number;
}) {
  const id = useId();
  const [adding, setAdding] = useState(false);
  const [seen, setSeen] = useState(addSignal);
  if (addSignal !== seen) {
    setSeen(addSignal);
    setAdding(true);
  }
  const { act, saving, problem, setProblem, notice } = useAct(reload);

  const cancelAdding = () => {
    setProblem(null);
    setAdding(false);
  };

  return (
    <section className="card your-accounts" aria-labelledby={`${id}-title`}>
      <div className="card-head">
        <h2 id={`${id}-title`}>Your accounts</h2>
        {changeable && !adding && (
          <button type="button" className="button button-quiet" onClick={() => setAdding(true)}>
            Add account
          </button>
        )}
      </div>
      <Messages problem={problem} notice={notice} />
      {adding && changeable && (
        <FormSheet title="Add an account" saving={saving} problem={problem} onClose={cancelAdding}>
          <AddAccountForm
            saving={saving}
            onProblem={setProblem}
            onCancel={cancelAdding}
            onSave={async (input) => {
              const saved = await act(
                () => client.addAccount.mutate(input),
                `Added ${input.name}.`,
              );
              if (saved) setAdding(false);
            }}
          />
        </FormSheet>
      )}
      <ul className="account-list">
        {data.accounts.map((account) => (
          <li key={account.id}>
            <div className="account-row">
              <p>
                <strong>{account.name}</strong>
                <span className="help">
                  {account.isPrimaryChecking
                    ? 'Bills and card payments come out of here'
                    : TYPE_NAMES[account.type]}
                </span>
              </p>
              <strong className="account-balance">
                {account.balanceCents === null ? '—' : formatMoney(account.balanceCents)}
              </strong>
            </div>
            <div className="account-row">
              <span className="help">{updatedText(account.balanceDate, data.today)}</span>
              {changeable && (
                <button
                  type="button"
                  className="button button-quiet"
                  aria-label={`Update ${account.name}`}
                  onClick={() => onUpdate(account.id)}
                >
                  Update
                </button>
              )}
            </div>
          </li>
        ))}
        <li>
          <div className="account-row">
            <p>
              <strong>Brokerage</strong>
              <span className="help">Calculated from holdings and cash</span>
            </p>
            <strong className="account-balance">{formatMoney(summary.brokerageCents)}</strong>
          </div>
          <div className="account-row">
            <a href="#holdings">Manage holdings ↓</a>
          </div>
        </li>
      </ul>
    </section>
  );
}

function AddAccountForm({
  saving,
  onProblem,
  onCancel,
  onSave,
}: {
  saving: boolean;
  onProblem: (problem: string | null) => void;
  onCancel: () => void;
  onSave: (input: { name: string; type: SetupAccountType; balanceCents: number }) => void;
}) {
  const id = useId();
  const [name, setName] = useState('');
  const [type, setType] = useState<SetupAccountType>('checking');
  const [balance, setBalance] = useState('');

  return (
    <form
      className="income-form"
      aria-label="Add an account"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const problem = accountDraftError({ name, type, balanceText: balance });
        onProblem(problem ?? null);
        const balanceCents = parseDollars(balance);
        if (problem !== undefined || balanceCents === undefined) return;
        onSave({ name: name.trim(), type, balanceCents });
      }}
    >
      <div className="income-fields">
        <Field maxLength={NAME_MAX_LENGTH} label="Name" value={name} onValue={setName} />
        <div className="field">
          <label htmlFor={`${id}-type`}>Type</label>
          <select
            id={`${id}-type`}
            value={type}
            onChange={(e) => setType(e.target.value as SetupAccountType)}
          >
            {SETUP_ACCOUNT_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_NAMES[t]}
              </option>
            ))}
          </select>
        </div>
        <Field label="Balance today" inputMode="decimal" value={balance} onValue={setBalance} />
      </div>
      <div className="form-actions">
        <button type="button" className="button button-quiet" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button" disabled={saving}>
          Save account
        </button>
      </div>
    </form>
  );
}
