import { describe, expect, it } from 'vitest';
import { accountSummary, owedNote, updatedText } from './accountSummary';

const card = (nickname: string, statementCents: number, paidCents: number | null = null) => ({
  nickname,
  statement: { statementCents, paidCents },
});

describe('P4-03 the account tiles (spec §6.5, design/Accounts.png)', () => {
  it('adds up each kind of account, the cards owed and the net total', () => {
    expect(
      accountSummary({
        accounts: [
          { type: 'checking', balanceCents: 114_012 },
          { type: 'savings', balanceCents: 1_842_055 },
        ],
        holdingsCents: 6_617_124,
        brokerageCashCents: 15_445,
        savingsMovedCents: 51_458,
        cards: [
          card('Cash-back card', 128_417),
          card('Travel card', 96_840),
          card('Store card', 48_743, 10_000),
          { nickname: 'Gas card', statement: null },
        ],
      }),
    ).toEqual({
      checkingCents: 114_012,
      savingsCents: 1_842_055,
      cashCents: null,
      brokerageCents: 6_632_569,
      holdingsCents: 6_617_124,
      brokerageCashCents: 15_445,
      savingsMovedCents: 51_458,
      owedCents: 264_000,
      statementCount: 3,
      missingCards: ['Gas card'],
      netCents: 8_324_636,
    });
  });

  it('has a cash total when there is a cash account, and skips unentered balances', () => {
    const summary = accountSummary({
      accounts: [
        { type: 'cash', balanceCents: 12_000 },
        { type: 'checking', balanceCents: null },
      ],
      holdingsCents: 0,
      brokerageCashCents: 0,
      savingsMovedCents: 0,
      cards: [card('Paid off', 5_000, 6_000)],
    });

    expect(summary).toMatchObject({
      checkingCents: 0,
      cashCents: 12_000,
      owedCents: 0,
      netCents: 12_000,
    });
  });

  it('says how many statements there are and which cards are missing', () => {
    expect(owedNote(3, ['Gas card'])).toBe('3 statements · Gas card not entered');
    expect(owedNote(1, [])).toBe('1 statement');
    expect(owedNote(0, ['Gas card', 'Travel card'])).toBe(
      '0 statements · Gas card, Travel card not entered',
    );
    expect(owedNote(0, [])).toBe('No cards');
  });

  it('says when a balance was last updated', () => {
    expect(updatedText('2026-11-15', '2026-11-18')).toBe('Updated Sun, Nov 15 · 3 days ago');
    expect(updatedText('2026-11-17', '2026-11-18')).toBe('Updated Tue, Nov 17 · 1 day ago');
    expect(updatedText('2026-11-18', '2026-11-18')).toBe('Updated today');
    expect(updatedText(null, '2026-11-18')).toBe('No balance entered yet.');
  });
});
