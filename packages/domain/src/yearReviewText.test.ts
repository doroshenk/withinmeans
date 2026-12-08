import { describe, expect, it } from 'vitest';
import type { YearReview } from './yearReview';
import { coverageText, highlightCards, nextYearSteps } from './yearReviewText';

const covered = (name: string, ym: string, pct: number | null, fullCount: number) => ({
  ym,
  name,
  pct,
  fullCount,
  count: 12,
});

/** Only the parts the sentences read, with the design's 2026 figures. */
function review(over: Record<string, unknown> = {}): YearReview {
  const base = {
    year: 2026,
    preview: true,
    comparedWith: '2025',
    highlights: {
      best: { ym: '2026-11', name: 'November', keptCents: 175_000 },
      toughest: {
        label: 'Toughest month',
        ym: '2026-03',
        name: 'March',
        keptCents: -92_300,
        note: null,
        bill: 'Roof repair ($1,850 one-time bill)',
      },
      investment: {
        growthPct: 61,
        cents: 2_181_800,
        previousCents: 1_357_000,
        comparedCents: 2_181_800,
        coversPct: 13,
      },
      category: { name: 'Housing', increaseCents: 242_000 },
    },
    covered: {
      first: covered('January', '2026-01', 11, 6),
      latest: covered('November', '2026-11', 13, 6),
    },
    nextYear: {
      nextBill: { name: 'Phone', neededCents: 584 },
      overEstimate: ['Electric', 'Water & sewer', 'Streaming'],
      oneTime: { totalCents: 515_500, monthlyCents: 42_958 },
    },
  };
  return { ...base, ...over } as unknown as YearReview;
}

const highlights = (part: Record<string, unknown>) =>
  review({ highlights: { ...review().highlights, ...part } });

describe('P5-02 highlight cards (spec §5.12)', () => {
  it('shows the design’s four highlights', () => {
    expect(highlightCards(review())).toEqual([
      { key: 'best', title: 'Best month', value: 'November', text: 'Kept $1,750.', tone: 'good' },
      {
        key: 'toughest',
        title: 'Toughest month',
        value: 'March',
        text: 'Spent $923 more than came in. Roof repair ($1,850 one-time bill).',
        tone: 'warning',
      },
      {
        key: 'investment',
        title: 'Investment income',
        value: 'Up 61%',
        text: '$21,818 vs $13,570 in 2025. It covers 13% of monthly bills.',
        tone: 'good',
      },
      {
        key: 'category',
        title: 'Biggest category jump',
        value: 'Housing',
        text: '↑ $2,420 vs 2025.',
        tone: 'plain',
      },
    ]);
  });

  it('words a tightest month that kept money, and a best month that did not', () => {
    const [best, toughest] = highlightCards(
      highlights({
        best: { ym: '2026-01', name: 'January', keptCents: -5_000 },
        toughest: {
          label: 'Tightest month',
          ym: '2026-06',
          name: 'June',
          keptCents: 4_000,
          note: null,
          bill: null,
        },
      }),
    );

    expect(best?.text).toBe('Spent $50 more than came in.');
    expect(toughest).toMatchObject({ title: 'Tightest month', text: 'Kept $40.' });
  });

  it('words investment income that fell, or has nothing to be compared with', () => {
    const card = (investment: Record<string, unknown>) =>
      highlightCards(
        highlights({ investment: { ...review().highlights.investment, ...investment } }),
      ).find((c) => c.key === 'investment');

    expect(card({ growthPct: -8 })).toMatchObject({ value: 'Down 8%', tone: 'plain' });
    expect(
      card({ growthPct: null, previousCents: null, comparedCents: null, coversPct: null }),
    ).toMatchObject({ value: '$21,818', text: '$21,818 this year.', tone: 'plain' });
    expect(card({ previousCents: null, comparedCents: null, coversPct: null })?.text).toBe(
      '$21,818 this year. The change is since January.',
    );
  });

  it('leaves out what there is nothing to say about', () => {
    const cards = highlightCards(highlights({ best: null, toughest: null, category: null }));

    expect(cards.map((c) => c.key)).toEqual(['investment']);
  });
});

describe('P5-02 the coverage sentence (spec §5.12)', () => {
  const text = (first: unknown, latest: unknown) =>
    coverageText(review({ covered: { first, latest } }));
  const january = covered('January', '2026-01', 11, 6);

  it('says how coverage moved since the first month', () => {
    expect(coverageText(review())).toBe(
      'Coverage grew from 11% to 13%. As many bills are fully covered as in January.',
    );
    expect(text(january, covered('May', '2026-05', 9, 5))).toBe(
      'Coverage fell from 11% to 9%. 1 fewer bill is fully covered than in January.',
    );
    expect(text(january, covered('May', '2026-05', 11, 8))).toBe(
      'Coverage held at 11%. 2 more bills are fully covered than in January.',
    );
    expect(text(january, covered('May', '2026-05', 11, 7))).toContain(
      '1 more bill is fully covered',
    );
    expect(text(january, covered('May', '2026-05', 11, 4))).toContain(
      '2 fewer bills are fully covered',
    );
  });

  it('says only where it stands with one month, and nothing with none', () => {
    expect(text(january, january)).toBe('Investment income covers 11% of recurring bills.');
    expect(text(null, null)).toBeNull();
    expect(text(covered('January', '2026-01', null, 0), january)).toBeNull();
    expect(text(january, covered('May', '2026-05', null, 0))).toBeNull();
  });
});

describe('P5-02 getting ready for next year (spec §5.12)', () => {
  const today = '2026-11-18';

  it('lists the design’s four steps', () => {
    expect(nextYearSteps(review(), today)).toEqual([
      {
        key: 'splits',
        title: 'Set your 2027 splits',
        text: 'Investment income is up 61%. About $5.84 more a month to checking would fully cover the next bill, Phone.',
      },
      {
        key: 'estimates',
        title: 'Update bill estimates',
        text: '3 recurring bills ran over their estimate most months: Electric, Water & sewer, Streaming.',
      },
      {
        key: 'one-time',
        title: 'Plan for big one-time bills',
        text: 'One-time bills were $5,155 this year. Setting aside about $430 a month keeps a month like March from going over.',
      },
      {
        key: 'start',
        title: 'Start January 2027',
        text: 'Carries over unmoved balances, unpaid card balances and your splits.',
      },
    ]);
  });

  it('drops the steps with nothing to do and words what is left', () => {
    const steps = nextYearSteps(
      review({
        highlights: {
          ...review().highlights,
          toughest: null,
          investment: { ...review().highlights.investment, growthPct: null },
        },
        nextYear: {
          nextBill: null,
          overEstimate: [],
          oneTime: { totalCents: 0, monthlyCents: 0 },
        },
      }),
      today,
    );

    expect(steps.map((s) => s.key)).toEqual(['splits', 'start']);
    expect(steps[0]?.text).toBe('Check that your splits still suit you.');
  });

  it('counts one low estimate, and saves for one-time bills when no month went over', () => {
    const steps = nextYearSteps(
      review({
        highlights: {
          ...review().highlights,
          toughest: { ...review().highlights.toughest, label: 'Tightest month' },
        },
        nextYear: { ...review().nextYear, overEstimate: ['Electric'] },
      }),
      today,
    );

    expect(steps[1]?.text).toBe('1 recurring bill ran over its estimate most months: Electric.');
    expect(steps[2]?.text).toBe(
      'One-time bills were $5,155 this year. Setting aside about $430 a month would be ready for the next ones.',
    );
  });

  it('names the month a change is measured from when there is no year before', () => {
    const card = highlightCards(
      review({
        covered: {
          first: covered('January', '2026-01', 11, 6),
          latest: covered('November', '2026-11', 13, 6),
        },
        highlights: {
          ...review().highlights,
          investment: {
            growthPct: 20,
            cents: 1_200_000,
            previousCents: null,
            comparedCents: null,
            coversPct: null,
          },
        },
      }),
    ).find((c) => c.key === 'investment');

    expect(card?.text).toBe('$12,000 this year. The change is since January.');
  });

  it('drops the start step once January is no longer there to start', () => {
    const done = review({ preview: false });

    expect(nextYearSteps(done, '2027-01-12', false).map((s) => s.key)).not.toContain('start');
    expect(nextYearSteps(done, '2027-01-12', true).map((s) => s.key)).toContain('start');
  });

  it('stays through January for the year just ended, and is gone after', () => {
    const done = review({ preview: false });

    expect(nextYearSteps(done, '2027-01-12')).toHaveLength(4);
    expect(nextYearSteps(done, '2027-02-10')).toEqual([]);
    expect(nextYearSteps(done, '2028-01-12')).toEqual([]);
  });
});
