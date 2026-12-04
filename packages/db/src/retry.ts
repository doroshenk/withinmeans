export interface RetryOptions {
  maxTries: number;
  /** Base delay between tries; grows linearly. Default 10 ms. */
  delayMs?: number;
  /**
   * A source of numbers from 0 up to 1. When given, each pause is between half and one and a half
   * times as long, so that callers that collided do not come back together and collide again.
   */
  random?: () => number;
  /** Told of each retry, after the pause. Throwing from it ends the retrying with that error. */
  onRetry?: (error: unknown) => void;
}

/** Postgres serialization failure, plus DSQL's optimistic-concurrency codes. */
const RETRYABLE = new Set(['40001', 'OC000', 'OC001']);

function isRetryable(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && 'code' in err && RETRYABLE.has(String(err.code))
  );
}

/** Runs fn, retrying on DSQL's optimistic-concurrency (serialization) error. */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  const delayMs = opts.delayMs ?? 10;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (!isRetryable(err) || attempt >= opts.maxTries) throw err;
      const spread = opts.random === undefined ? 1 : 0.5 + opts.random();
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt * spread));
      opts.onRetry?.(err);
    }
  }
}
