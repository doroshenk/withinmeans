import { useId } from 'react';
import { Messages } from '../investing/Messages';
import { useAct } from '../investing/useAct';
import type { BalancesClient, BalancesData } from './types';
import { UpdateBalanceForm } from './UpdateBalanceForm';

/** An account chosen elsewhere on the page; `turn` goes up each time one is. */
export interface Picked {
  accountId: string;
  turn: number;
}

/** The Accounts page's "Update a balance". */
export function UpdateBalanceCard({
  data,
  client,
  reload,
  picked,
}: {
  data: BalancesData;
  client: BalancesClient;
  /** Fetches what the server has now. */
  reload: () => Promise<void>;
  picked: Picked | null;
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
          key={picked?.turn ?? 0}
          {...(picked !== null && { initialAccountId: picked.accountId })}
          cancelable
          accounts={data.accounts}
          categories={data.categories}
          today={data.today}
          saving={saving}
          onProblem={setProblem}
          onSave={(input, account) =>
            act(async () => {
              try {
                await client.updateBalance.mutate(input);
              } catch (error) {
                // A refused difference means the figures moved: show the current ones.
                await reload().catch(() => {});
                throw error;
              }
            }, `Saved ${account.name}’s balance.`)
          }
        />
      )}
    </section>
  );
}
