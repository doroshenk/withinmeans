import { SPLIT_PRESETS, type ReviewMonthInput, type YearReviewPageData } from '@withinmeans/domain';
import { describe, expect, it } from 'vitest';
import { yearReview2026 } from '../yearReviewFixture';
import { pdfContent, type PdfContent, type PdfSectionKey } from './pdfContent';

const pad = (n: number) => String(n).padStart(2, '0');
const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;

/** The §10 data for 2025: money out $66,190, investment income $13,570, August over by $200. */
const month2025 = (_: unknown, i: number): ReviewMonthInput => {
  const moved = i === 11 ? 23_603 : 23_602;
  const other = i === 11 ? 665_075 : 600_000;
  const out = i === 7 ? other + moved + 20_000 : i === 0 ? 545_398 : 543_000;
  return {
    ym: `2025-${pad(i + 1)}`,
    status: 'closed',
    bills: [
      {
        name: 'Everything',
        categoryId: 'home',
        estimateCents: out,
        actualCents: null,
        kind: 'recurring',
      },
    ],
    paychecks: [],
    otherIncome: [{ amountCents: other }],
    cards: [],
    checkingMovedCents: moved,
  };
};

/** Seen in January 2026, so 2025 is final and next year's steps still show. */
const data2025: YearReviewPageData = {
  today: '2026-01-10',
  year: 2025,
  toStart: null,
  months: Array.from({ length: 12 }, month2025),
  previousMonths: Array.from({ length: 12 }, (_, i) => ({
    ym: `2024-${pad(i + 1)}`,
    status: 'not-started' as const,
    bills: [],
    paychecks: [],
    otherIncome: [],
    cards: [],
    checkingMovedCents: 0,
  })),
  trades: [],
  payments: Array.from({ length: 12 }, (_, i) => ({
    id: `p-${i}`,
    ticker: 'JEPQ',
    date: `2025-${pad(i + 1)}-10`,
    amountCents: i === 11 ? 113_087 : 113_083,
    incomeType: 'monthly' as const,
  })),
  settings: (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
    effectiveYm: '2025-01',
    incomeType,
    split: balanced[incomeType],
  })),
  categories: [{ id: 'home', name: 'Housing', colorIndex: 0 }],
  recurring: [],
  schedules: [],
  balances: [{ name: 'Checking', startCents: 105_000, endCents: 115_000 }],
  cardsOwed: { startCents: 131_000, endCents: 128_400 },
};

const section = (content: PdfContent, key: PdfSectionKey) => {
  const found = content.sections.find((s) => s.key === key);
  if (found === undefined) throw new Error(`no ${key} section`);
  return found;
};
const words = (content: PdfContent, key: PdfSectionKey) => JSON.stringify(section(content, key));
const rows = (content: PdfContent, key: PdfSectionKey) =>
  section(content, key).blocks.flatMap((b) =>
    b.kind === 'table' ? b.rows.map((r) => r.cells) : [],
  );

describe('P5-03 the PDF content (spec §5.12)', () => {
  it('Content model for 2025 contains every section with the T23 numbers', () => {
    const content = pdfContent(data2025);

    expect(content.title).toBe('Your 2025 in review');
    expect(content.sections.map((s) => s.key)).toEqual([
      'verdict',
      'totals',
      'months',
      'highlights',
      'investment',
      'covered',
      'spending',
      'balances',
      'next-year',
    ]);
    expect(words(content, 'verdict')).toContain('You lived within your means 11 of 12 months.');
    expect(words(content, 'verdict')).toContain('$9,293');
    expect(words(content, 'totals')).toContain('$75,483');
    expect(words(content, 'totals')).toContain('$66,190');
    expect(words(content, 'totals')).toContain('$13,570');
    expect(words(content, 'totals')).toContain('$9,293');
    expect(rows(content, 'months')).toHaveLength(12);
    expect(rows(content, 'months')[7]?.slice(0, 4)).toEqual([
      'August',
      '$6,236',
      '$6,436',
      '−$200',
    ]);
    expect(words(content, 'highlights')).toContain('August');
    expect(words(content, 'investment')).toContain('$13,570');
    expect(words(content, 'covered')).toContain('Moved to checking for bills');
    expect(rows(content, 'spending')).toEqual([['Housing', '$66,190', '100%']]);
    expect(rows(content, 'balances')).toEqual([
      ['Checking', '$1,050', '$1,150', '↑ $100'],
      ['Credit cards owed', '−$1,310', '−$1,284', '↑ $26 less owed'],
    ]);
    expect(section(content, 'next-year').title).toBe('Getting ready for 2026');
  });

  it('a finished year has no watermark and is not called a preview', () => {
    const content = pdfContent(data2025);

    expect(content.watermark).toBeNull();
    expect(content.previewText).toBeNull();
    expect(content.fileName).toBe('within-means-2025-review.pdf');
  });

  it('the year still running is a preview, with its projected months marked', () => {
    const content = pdfContent(yearReview2026);

    expect(content.watermark).toBe('Preview');
    expect(content.previewText).toMatch(/^Preview · /);
    expect(content.fileName).toBe('within-means-2026-review-preview.pdf');
    expect(rows(content, 'months').map((r) => r[0])).toContain('December (projected)');
    const bars = section(content, 'months').blocks.find((b) => b.kind === 'bars');
    expect(bars?.kind === 'bars' && bars.bars.map((b) => b.projected)).toEqual([
      ...Array(10).fill(false),
      true,
      true,
    ]);
    // March went over: its bar hangs under the line.
    expect(bars?.kind === 'bars' && bars.bars[2]?.size).toBeLessThan(0);
  });

  it('says that the dashed bars of the coverage trend are projected', () => {
    expect(words(pdfContent(yearReview2026), 'covered')).toContain('Dashed bars are projected.');
    expect(words(pdfContent(data2025), 'covered')).not.toContain('are projected');
  });

  it('compares with the year before when there is one', () => {
    // Seen in 2027, so only the ten months both years have are counted at all.
    const content = pdfContent({
      ...yearReview2026,
      today: '2027-03-10',
      previousMonths: yearReview2026.months.map((m) => ({
        ...m,
        ym: m.ym.replace('2026', '2025'),
      })),
    });

    expect(words(content, 'totals')).toContain('vs 2025');
    const table = section(content, 'spending').blocks.find((b) => b.kind === 'table');
    expect(table?.kind === 'table' && table.head).toContain('vs 2025');
  });

  it('leaves out next year once it is under way, and says where balances come from', () => {
    const content = pdfContent({ ...data2025, today: '2026-02-10', balances: [], cardsOwed: null });

    expect(content.sections.map((s) => s.key)).not.toContain('next-year');
    expect(words(content, 'balances')).toContain(
      'Balances entered on the Accounts page show here.',
    );
  });

  it('uses no arrow the fonts cannot draw', () => {
    expect(JSON.stringify(pdfContent(yearReview2026))).not.toContain('→');
  });
});

describe('F-04 quarterly dividends in the PDF', () => {
  it('lists quarterly dividends and reinvest quarterly', () => {
    const content = pdfContent({
      ...data2025,
      payments: [
        ...data2025.payments,
        { id: 'q', ticker: 'KO', date: '2025-03-17', amountCents: 50_000, incomeType: 'quarterly' },
      ],
    });

    expect(words(content, 'investment')).toContain('Quarterly dividends');
    expect(words(content, 'investment')).toContain('Reinvest · quarterly payers');
  });
});
