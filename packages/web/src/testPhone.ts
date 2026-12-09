import { afterEach, beforeEach, vi } from 'vitest';

/**
 * Test helper: the tests in the `describe` that calls this run at a phone's width. jsdom has no
 * layout, so `matchMedia` is faked to answer max-width queries for 390px.
 */
export function onAPhone() {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => {
      const max = /max-width:\s*(\d+)px/.exec(query);
      return {
        matches: max ? 390 <= Number(max[1]) : false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      };
    });
  });
  afterEach(() => vi.unstubAllGlobals());
}
