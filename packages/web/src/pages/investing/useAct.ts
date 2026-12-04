import { useState } from 'react';
import { apiErrorMessage } from '../../auth/errors';

const RELOAD_ERROR = 'Saved, but this page couldn’t refresh. Reload it before trying again.';

/** Runs a section's changes: one at a time, then shows what the server now has. */
export function useAct(reload: () => Promise<void>) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** Resolves true once the change is saved. */
  const act = async (change: () => Promise<unknown>, done?: string): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    setNotice(null);
    setProblem(null);
    try {
      await change();
    } catch (error) {
      setProblem(apiErrorMessage(error));
      setSaving(false);
      return false;
    }
    // The change is saved. If this reload fails, keep what is shown.
    try {
      await reload();
      if (done !== undefined) setNotice(done);
    } catch {
      setProblem(RELOAD_ERROR);
    }
    setSaving(false);
    return true;
  };

  return { act, saving, problem, setProblem, notice };
}

export type Act = ReturnType<typeof useAct>;
