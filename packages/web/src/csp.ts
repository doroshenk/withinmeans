import { useJitlessValidation } from '@withinmeans/domain';
import { applyTokens } from './theme/applyTokens';

/** H-02: what the app does first, so it keeps to the site's Content-Security-Policy. */
export function startUnderCsp(doc: Document): void {
  useJitlessValidation();
  applyTokens(doc);
}
