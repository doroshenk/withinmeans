import { describe, expect, it } from 'vitest';
import { startUnderCsp } from './csp';

describe('H-02: starting the app under a strict Content-Security-Policy', () => {
  it('applies the theme colours', () => {
    startUnderCsp(document);

    expect(document.head.textContent).toContain('--color-primary');
  });
});
