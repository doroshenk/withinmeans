import { z } from 'zod';

/**
 * H-02: Zod compiles schemas with `new Function` when it can, and finds out by trying. Under the
 * site's Content-Security-Policy (no `unsafe-eval`) that try is blocked and reported as a
 * violation, even though Zod catches it. Jitless mode never tries. Called once at app start.
 */
export function useJitlessValidation(): void {
  z.config({ jitless: true });
}

// On import too: Zod probes the first time a schema is used, which can be while the app's own
// modules load, before any app code runs. `index.ts` exports this module first.
useJitlessValidation();
