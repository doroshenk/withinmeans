import { describe, expect, it } from 'vitest';
import { changeText } from './format';

describe('P5-02 a change from the year before', () => {
  it('points up or down, with the percent when there is one', () => {
    expect(changeText({ cents: 629_000, pct: 8 })).toBe('↑ $6,290 (+8%)');
    expect(changeText({ cents: -15_200, pct: -1 })).toBe('↓ $152 (−1%)');
    expect(changeText({ cents: 5_000, pct: null })).toBe('↑ $50');
  });

  it('points nowhere when nothing changed', () => {
    expect(changeText({ cents: 0, pct: 0 })).toBe('No change');
  });
});
