import { useRef, useState } from 'react';
import { apiErrorMessage } from '../../auth/errors';

const RELOAD_ERROR = 'Saved, but this page couldn’t refresh. Reload it before trying again.';

/**
 * Runs a section's changes one after another, showing after each what the server now has. A change
 * made while another is saving waits its turn: nothing typed is dropped.
 */
export function useAct(reload: () => Promise<void>) {
  const [pending, setPending] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const run = async (change: () => Promise<unknown>, done?: string): Promise<boolean> => {
    try {
      await change();
    } catch (error) {
      setProblem(apiErrorMessage(error));
      return false;
    }
    // The change is saved. If this reload fails, keep what is shown.
    try {
      await reload();
      if (done !== undefined) setNotice(done);
    } catch {
      setProblem(RELOAD_ERROR);
    }
    return true;
  };

  /** Resolves true once the change is saved. */
  const act = (change: () => Promise<unknown>, done?: string): Promise<boolean> => {
    setPending((n) => n + 1);
    setNotice(null);
    setProblem(null);
    const result = queue.current.then(() => run(change, done));
    queue.current = result.finally(() => setPending((n) => n - 1));
    return result;
  };

  return { act, saving: pending > 0, problem, setProblem, notice };
}

export type Act = ReturnType<typeof useAct>;
