import { describe, expect, it } from 'vitest';
import { startUnderCsp } from './csp';

describe('H-02: starting the app under a strict Content-Security-Policy', () => {
  it('applies the theme colours', () => {
    startUnderCsp(document);

    // As a constructed stylesheet where the browser has them (jsdom does), else a <style>.
    const css = [
      ...document.adoptedStyleSheets.flatMap((sheet) =>
        [...sheet.cssRules].map((rule) => rule.cssText),
      ),
      ...[...document.querySelectorAll('style')].map((style) => style.textContent ?? ''),
    ].join(' ');
    expect(css).toContain('--color-primary');
  });
});
