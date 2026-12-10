/**
 * H-02: Zod compiles schemas with `new Function` when it can, and finds out by trying. Under the
 * site's Content-Security-Policy (no 'unsafe-eval') that try is blocked and reported as a
 * violation, even though Zod catches it. Jitless mode never tries. This must run before any schema
 * is built, so it is the first import of every entry (`main.tsx`, and the harness pages); the API
 * keeps compiled schemas.
 */
import { z } from 'zod';

z.config({ jitless: true });
