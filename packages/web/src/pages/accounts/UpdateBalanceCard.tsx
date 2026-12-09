import { useId, useState } from 'react';
import { Messages } from '../investing/Messages';
import { useAct } from '../investing/useAct';
import type { BalancesClient, BalancesData } from './types';
import { UpdateBalanceForm } from './UpdateBalanceForm';
import { FormOnDemand } from '../../shell/FormSheet';
import { PHONE_QUERY, useMediaQuery } from '../../shell/useMediaQuery';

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
  // As the form decides it: once, when the page opens.
  const [onPhone] = useState(useMediaQuery(PHONE_QUERY));
  const [open, setOpen] = useState(false);
  // "Update" beside an account opens the sheet on it.
  const [seen, setSeen] = useState(picked?.turn);
  if (picked !== null && picked.turn !== seen) {
    setSeen(picked.turn);
    if (onPhone) setOpen(true);
  }

  return (
    <section className="card update-balance" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Update a balance</h2>
      <Messages problem={problem} notice={notice} />
      {data.accounts.length === 0 ? (
        <p className="help">No checking, savings or cash account yet.</p>
      ) : (
        <FormOnDemand
          label="+ Update a balance"
          title="Update a balance"
          open={open}
          onOpenChange={setOpen}
          onClose={() => setProblem(null)}
          saving={saving}
          problem={problem}
        >
          {(done) => (
            <UpdateBalanceForm
              key={picked?.turn ?? 0}
              {...(picked !== null && { initialAccountId: picked.accountId })}
              cancelable
              onCancel={done}
              accounts={data.accounts}
              categories={data.categories}
              today={data.today}
              saving={saving}
              onProblem={setProblem}
              onSave={async (input, account) => {
                const saved = await act(async () => {
                  try {
                    await client.updateBalance.mutate(input);
                  } catch (error) {
                    // A refused difference means the figures moved: show the current ones.
                    await reload().catch(() => {});
                    throw error;
                  }
                }, `Saved ${account.name}’s balance.`);
                if (saved) done();
                return saved;
              }}
            />
          )}
        </FormOnDemand>
      )}
    </section>
  );
}
