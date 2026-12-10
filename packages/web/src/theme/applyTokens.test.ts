import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTokens } from './applyTokens';
import { tokensToCss } from './tokens';

afterEach(() => vi.unstubAllGlobals());

describe('H-02: the theme colours under a strict Content-Security-Policy', () => {
  it('adopts a constructed stylesheet, so no inline <style> element is needed', () => {
    const replaced: string[] = [];
    class FakeSheet {
      replaceSync(css: string) {
        replaced.push(css);
      }
    }
    vi.stubGlobal('CSSStyleSheet', FakeSheet);
    Object.defineProperty(document, 'adoptedStyleSheets', {
      value: [],
      writable: true,
      configurable: true,
    });

    applyTokens(document);

    expect(document.querySelectorAll('style')).toHaveLength(0);
    expect(replaced).toEqual([`:root {\n${tokensToCss()}\n}`]);
    expect(document.adoptedStyleSheets).toHaveLength(1);
  });

  it('falls back to a <style> element in a browser without constructed stylesheets', () => {
    // jsdom has none.
    Reflect.deleteProperty(document, 'adoptedStyleSheets');

    applyTokens(document);

    expect(document.head.querySelector('style')?.textContent).toContain('--color-primary');
  });
});
