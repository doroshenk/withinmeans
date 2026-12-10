import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { useJitlessValidation } from './validation';

describe('H-02: validation under a strict Content-Security-Policy', () => {
  it('turns off Zod’s eval probe, which a strict policy reports even though Zod catches it', () => {
    useJitlessValidation();

    expect(z.config().jitless).toBe(true);
  });

  it('is on as soon as the module loads, before any app code runs', async () => {
    vi.resetModules();
    const fresh = await import('zod');
    fresh.z.config({ jitless: false });

    await import('./validation');

    expect(fresh.z.config().jitless).toBe(true);
  });
});
