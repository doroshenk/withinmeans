import type { Act } from './useAct';

export function Messages({ problem, notice }: Pick<Act, 'problem' | 'notice'>) {
  return (
    <>
      {notice !== null && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
    </>
  );
}
