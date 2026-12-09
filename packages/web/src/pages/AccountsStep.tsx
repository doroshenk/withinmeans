import {
  SETUP_ACCOUNT_TYPES,
  accountDraftError,
  dollarText,
  formatMoney,
  formatShortDate,
  monthOfDate,
  parseDollars,
  setupBalanceDateError,
  type SetupAccountType,
} from '@withinmeans/domain';
import { useCallback, useEffect, useState } from 'react';
import { GENERIC_ERROR, apiErrorMessage } from '../auth/errors';
import { useCan } from '../permissions';

export interface AccountRow {
  id: string;
  name: string;
  type: 'checking' | 'savings' | 'cash' | 'brokerage';
  balanceCents: number | null;
  isPrimaryChecking: boolean;
}

export interface SetupAccountsData {
  accounts: AccountRow[];
  cushionCents: number;
}

export interface AccountsClient {
  setupAccounts: { query: () => Promise<SetupAccountsData> };
  addAccount: {
    mutate: (input: {
      name: string;
      type: SetupAccountType;
      balanceCents: number;
      /** F-01: the day the balance is as of; omitted means today. */
      asOf?: string;
    }) => Promise<{ id: string }>;
  };
  /** F-01: the days a balance may be dated: the first month's first day through today. */
  setupBalanceDates: { query: () => Promise<{ today: string; earliest: string }> };
  removeAccount: { mutate: (input: { id: string }) => Promise<unknown> };
  setCushion: { mutate: (input: { cushionCents: number }) => Promise<unknown> };
}

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: SetupAccountsData };

/** F-01: the days a balance may be dated. */
interface BalanceDates {
  today: string;
  earliest: string;
}

const TYPE_LABEL: Record<AccountRow['type'], string> = {
  checking: 'Checking',
  savings: 'Savings',
  cash: 'Cash',
  brokerage: 'Brokerage',
};

/** Spec §3 step 2: bank accounts (name, type, balance and the day it is as of) and the checking cushion. */
export function AccountsStep({ client }: { client: AccountsClient }) {
  const can = useCan();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [name, setName] = useState('');
  const [type, setType] = useState<SetupAccountType>('checking');
  const [balance, setBalance] = useState('');
  const [dates, setDates] = useState<BalanceDates | null>(null);
  /** F-01: the day the balance is as of; today until changed. */
  const [asOf, setAsOf] = useState('');
  const [cushionDraft, setCushionDraft] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const data = await client.setupAccounts.query();
    setLoad({ kind: 'ready', data });
    setCushionDraft(undefined);
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([client.setupAccounts.query(), client.setupBalanceDates.query()]).then(
      ([data, days]) => {
        if (cancelled) return;
        setDates(days);
        setAsOf(days.today);
        setLoad({ kind: 'ready', data });
      },
      () => !cancelled && setLoad({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  if (load.kind === 'loading') return <p role="status">Loading…</p>;
  if (load.kind === 'error') return <p role="alert">{GENERIC_ERROR}</p>;
  const { data } = load;

  /** Runs one change, then shows what the server now has. */
  const act = async (change: () => Promise<unknown>) => {
    setProblem(null);
    try {
      await change();
      await reload();
    } catch (error) {
      setProblem(apiErrorMessage(error));
    }
  };

  const add = async () => {
    const today = dates?.today ?? asOf;
    const error =
      accountDraftError({ name, type, balanceText: balance, asOf, today }) ??
      (asOf === '' ? 'Pick the day of the balance.' : undefined) ??
      (dates === null
        ? undefined
        : setupBalanceDateError(asOf, dates.today, monthOfDate(dates.earliest)));
    if (error !== undefined) {
      setProblem(error);
      return;
    }
    await act(async () => {
      await client.addAccount.mutate({
        name: name.trim(),
        type,
        balanceCents: parseDollars(balance) ?? 0,
        // Today is the server's default: only another day is sent.
        ...(asOf !== today && { asOf }),
      });
      setName('');
      setBalance('');
      setAsOf(today);
    });
  };

  const saveCushion = async () => {
    if (cushionDraft === undefined) return;
    const cushionCents = parseDollars(cushionDraft);
    if (cushionCents === undefined || cushionCents < 0) {
      setProblem('Enter the cushion as a dollar amount, like 1,000.');
      setCushionDraft(undefined);
      return;
    }
    if (cushionCents === data.cushionCents) {
      setCushionDraft(undefined);
      return;
    }
    await act(() => client.setCushion.mutate({ cushionCents }));
  };

  return (
    <div className="accounts">
      {data.accounts.length === 0 ? (
        <p>
          {can.write
            ? 'No accounts yet. Add the account your paychecks land in first.'
            : 'No accounts yet. The owner or a full member will set them up.'}
        </p>
      ) : (
        <ul className="account-list" aria-label="Accounts">
          {data.accounts.map((account) => (
            <li key={account.id} className="account-row">
              <span className="account-main">
                <strong>{account.name}</strong>
                <small>
                  {TYPE_LABEL[account.type]}
                  {account.isPrimaryChecking && ' · '}
                  {account.isPrimaryChecking && <span>Primary checking</span>}
                </small>
              </span>
              <span className="account-balance">
                {account.balanceCents === null ? 'No balance' : formatMoney(account.balanceCents)}
              </span>
              {can.write && (
                <button
                  type="button"
                  className="category-delete"
                  aria-label={`Remove ${account.name}`}
                  onClick={() => void act(() => client.removeAccount.mutate({ id: account.id }))}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {problem !== null && <p role="alert">{problem}</p>}

      {can.write && (
        <form
          className="account-add"
          // The app says what is wrong, in its own words (the date has a min and max).
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <label>
            Account name
            <input
              type="text"
              placeholder="e.g. Joint checking"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Type
            <select value={type} onChange={(e) => setType(e.target.value as SetupAccountType)}>
              {SETUP_ACCOUNT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Balance as of
            <input
              type="date"
              value={asOf}
              min={dates?.earliest}
              max={dates?.today}
              onChange={(e) => setAsOf(e.target.value)}
            />
          </label>
          <label>
            {asOf === '' || asOf === dates?.today
              ? 'Balance today'
              : `Balance on ${formatShortDate(asOf)}`}
            <input
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
            />
          </label>
          <button type="submit" className="button">
            Add account
          </button>
        </form>
      )}

      <div className="account-cushion">
        <label htmlFor="cushion">Checking cushion</label>
        <input
          id="cushion"
          type="text"
          inputMode="decimal"
          value={cushionDraft ?? dollarText(data.cushionCents)}
          readOnly={!can.write}
          onChange={(e) => setCushionDraft(e.target.value)}
          onBlur={() => void saveCushion()}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <p className="account-help">
          The lowest your checking balance should ever get. The forecast shows how far above it you
          stay. Change it any time on the Accounts page.
        </p>
      </div>
    </div>
  );
}
