import { useId } from 'react';
import { Messages } from '../investing/Messages';
import { useAct } from '../investing/useAct';
import type { BalancesClient, BalancesData } from './types';
import { UpdateBalanceForm } from './UpdateBalanceForm';

/** The Accounts page's "Update a balance". */
export function UpdateBalanceCard({
  data,
  client,
  reload,
}: {
  data: BalancesData;
  client: BalancesClient;
  /** Fetches what the server has now. */
  reload: () => Promise<void>;
}) {
  const id = useId();
  const { act, saving, problem, setProblem, notice } = useAct(reload);

  return (
    <section className="card update-balance" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Update a balance</h2>
      <Messages problem={problem} notice={notice} />
      {data.accounts.length === 0 ? (
        <p className="help">No checking, savings or cash account yet.</p>
      ) : (
        <UpdateBalanceForm
          accounts={data.accounts}
          today={data.today}
          saving={saving}
          onProblem={setProblem}
          onSave={(input, account) =>
            act(() => client.updateBalance.mutate(input), `Saved ${account.name}’s balance.`)
          }
        />
      )}
    </section>
  );
}
