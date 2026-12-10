import { applyTokens } from './theme/applyTokens';

/**
 * H-02: what the app does first, so it keeps to the site's Content-Security-Policy. (Zod's jitless
 * setting is `jitless.ts`, imported before anything else.)
 */
export function startUnderCsp(doc: Document): void {
  applyTokens(doc);
}
