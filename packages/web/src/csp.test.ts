import { describe, expect, it } from 'vitest';
import { startUnderCsp } from './csp';

describe('H-02: starting the app under a strict Content-Security-Policy', () => {
  it('applies the theme colours', () => {
    startUnderCsp(document);

    // As a constructed stylesheet where the browser has them (jsdom does), else a <style>.
    const applied = document.adoptedStyleSheets.length + document.querySelectorAll('style').length;
    expect(applied).toBeGreaterThan(0);
  });
});
