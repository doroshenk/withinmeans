import { describe, expect, it } from 'vitest';
import { moneyIn } from './cashflow';
import { moneyInNowText, receivedDateChoices, receivedHintText } from './paycheckPage';

describe('P6-02 the "It landed" sheet (spec §6.15)', () => {
  it('before payday, offers today as early and opens with it', () => {
    expect(receivedDateChoices('2026-11-20', '2026-11-18')).toEqual({
      choices: [
        { date: '2026-11-18', label: 'Wed, Nov 18 (early)' },
        { date: '2026-11-20', label: 'Fri, Nov 20' },
      ],
      selected: '2026-11-18',
    });
  });

  it.each(['2026-11-20', '2026-11-24'])(
    'on or after payday (%s), offers the day before and opens with payday',
    (today) => {
      expect(receivedDateChoices('2026-11-20', today)).toEqual({
        choices: [
          { date: '2026-11-19', label: 'Thu, Nov 19 (early)' },
          { date: '2026-11-20', label: 'Fri, Nov 20' },
        ],
        selected: '2026-11-20',
      });
    },
  );

  it('says what was expected, and what the last one was', () => {
    expect(receivedHintText(322_500, 327_218)).toBe('Expected $3,225.00 · last one was $3,272.18');
    expect(receivedHintText(322_500, null)).toBe('Expected $3,225.00');
  });

  it('T8: says November’s money in, and the new one once the 20th lands', () => {
    const november = (nov20Cents: number | null) =>
      moneyInNowText(
        '2026-11',
        moneyIn({
          paychecks: [
            { expectedCents: 322_500, receivedCents: 327_218 },
            { expectedCents: 322_500, receivedCents: nov20Cents },
          ],
          otherIncome: [{ amountCents: 53_420 }],
          bills: [],
          cards: [],
          checkingMovedCents: 35_805,
        }),
      );

    expect(november(null)).toBe('November money in is now $7,389.43');
    expect(november(324_860)).toBe('November money in is now $7,413.03');
  });
});
