import { describe, expect, it, vi } from 'vitest';
import { withRetry } from './retry.js';

const occError = () => Object.assign(new Error('change conflicts'), { code: '40001' });

describe('withRetry', () => {
  it('retries on the serialization/OCC error code and then succeeds', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(occError())
      .mockRejectedValueOnce(occError())
      .mockResolvedValue('ok');
    await expect(withRetry(fn, { maxTries: 5 })).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('gives up after maxTries and rethrows the last error', async () => {
    const fn = vi.fn<() => Promise<string>>().mockRejectedValue(occError());
    await expect(withRetry(fn, { maxTries: 3 })).rejects.toMatchObject({ code: '40001' });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry other errors', async () => {
    const fn = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('boom'));
    await expect(withRetry(fn, { maxTries: 3 })).rejects.toThrow('boom');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('tells the caller of each retry, with the error that caused it', async () => {
    const onRetry = vi.fn<(error: unknown) => void>();
    const error = occError();
    const fn = vi.fn<() => Promise<string>>().mockRejectedValueOnce(error).mockResolvedValue('ok');
    await withRetry(fn, { maxTries: 5, onRetry });
    expect(onRetry.mock.calls).toEqual([[error]]);
  });

  it('stops retrying when the caller throws from that hook', async () => {
    const fn = vi.fn<() => Promise<string>>().mockRejectedValue(occError());
    const stop = () => {
      throw new Error('enough');
    };
    await expect(withRetry(fn, { maxTries: 5, onRetry: stop })).rejects.toThrow('enough');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('spacing the tries at random, so that files retrying together drift apart', () => {
  /** The pauses `withRetry` asks for, without waiting them out. */
  async function pauses(random?: () => number): Promise<number[]> {
    const asked: number[] = [];
    const timer = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      resume: () => void,
      ms: number,
    ) => {
      asked.push(ms);
      resume();
      return 0;
    }) as unknown as typeof setTimeout);
    try {
      const fn = vi.fn<() => Promise<string>>().mockRejectedValue(occError());
      await expect(
        withRetry(fn, { maxTries: 3, delayMs: 100, ...(random && { random }) }),
      ).rejects.toMatchObject({ code: '40001' });
    } finally {
      timer.mockRestore();
    }
    return asked;
  }

  it('pauses between half and one and a half times the usual wait', async () => {
    expect(await pauses(() => 0)).toEqual([50, 100]);
    expect(await pauses(() => 0.5)).toEqual([100, 200]);
    expect(await pauses(() => 0.999)).toEqual([149.9, 299.8]);
  });

  it('keeps the usual wait when no randomness is given', async () => {
    expect(await pauses()).toEqual([100, 200]);
  });
});
