import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { useJitlessValidation } from './validation';

describe('H-02: validation under a strict Content-Security-Policy', () => {
  it('turns off Zod’s eval probe, which a strict policy reports even though Zod catches it', () => {
    useJitlessValidation();

    expect(z.config().jitless).toBe(true);
  });
});
