import {
  BUCKET_LABELS,
  coverageText,
  highlightCards,
  netChipText,
  nextYearSteps,
  yearReview,
  type NextYearStep,
  type YearReview,
  type YearReviewPageData,
} from '@withinmeans/domain';
import { categoryColors, tokens } from '../../theme/tokens';
import {
  changeText,
  COVERED_HELP,
  KEPT_HELP,
  moved,
  NO_BALANCES,
  NO_DECEMBER_CARDS,
  NO_JANUARY,
  owedChange,
  totalNotes,
  TYPE_LABELS,
  whole,
} from './format';

export interface PdfFigure {
  label: string;
  value?: string;
  notes: string[];
  color?: string;
}

export interface PdfBar {
  label: string;
  value: string;
  /** Percent of the tallest bar; below zero hangs under the line. */
  size: number;
  projected: boolean;
}

export type PdfBlock =
  | { kind: 'text'; text: string; help?: boolean }
  | { kind: 'figures'; items: PdfFigure[] }
  | { kind: 'table'; head: string[]; rows: { cells: string[]; color?: string }[] }
  | { kind: 'bars'; bars: PdfBar[] };

export type PdfSectionKey =
  | 'verdict'
  | 'totals'
  | 'months'
  | 'highlights'
  | 'investment'
  | 'covered'
  | 'spending'
  | 'balances'
  | 'next-year';

export interface PdfSection {
  key: PdfSectionKey;
  title: string;
  blocks: PdfBlock[];
}

export interface PdfContent {
  fileName: string;
  title: string;
  previewText: string | null;
  /** Across every page of a year still running. */
  watermark: 'Preview' | null;
  sections: PdfSection[];
}

const TYPE_COLORS = {
  options: tokens.options,
  weekly: tokens.weeklyDaily,
  monthly: tokens.monthly,
  quarterly: tokens.quarterly,
};
const BUCKET_COLORS = {
  savings: tokens.savingsBucket,
  checking: tokens.checkingBucket,
  reinvest_weekly: tokens.weeklyDaily,
  reinvest_monthly: tokens.monthly,
  reinvest_quarterly: tokens.quarterly,
};

const percent = (pct: number | null) => (pct === null ? '–' : `${pct}%`);

/** A bar as a percent of the tallest, keeping which side of the line it is on. */
const sized = (value: number, tallest: number) =>
  tallest === 0 ? 0 : Math.round((value * 100) / tallest);

function verdict({ verdict, preview, year }: YearReview): PdfSection {
  return {
    key: 'verdict',
    title: preview ? `On track for ${year}` : `Your ${year}`,
    blocks: [
      { kind: 'text', text: verdict.headline },
      { kind: 'text', text: verdict.text },
      {
        kind: 'figures',
        items: [
          {
            label: preview ? 'On track to keep' : 'Kept',
            value: whole(verdict.keptCents),
            notes: verdict.keptPct === null ? [] : [`${verdict.keptPct}% of your spending money`],
          },
        ],
      },
    ],
  };
}

function totals(review: YearReview): PdfSection {
  const notes = totalNotes(review);
  const items = (
    [
      ['Money in', 'moneyIn', tokens.income],
      ['Money out', 'moneyOut', tokens.expense],
      ['Investment income', 'investment', tokens.options],
      ['Kept', 'kept', tokens.primary],
    ] as const
  ).map(([label, key, color]) => {
    const { cents, change } = review.totals[key];
    const compared = change === null ? [] : [`${changeText(change)} vs ${review.comparedWith}`];
    return { label, value: whole(cents), notes: [...compared, notes[key]], color };
  });
  return { key: 'totals', title: 'Totals', blocks: [{ kind: 'figures', items }] };
}

function months(review: YearReview): PdfSection {
  const tallest = Math.max(0, ...review.months.map((m) => Math.abs(m.keptCents)));
  return {
    key: 'months',
    title: 'What you kept each month',
    blocks: [
      { kind: 'text', text: KEPT_HELP, help: true },
      {
        kind: 'bars',
        bars: review.months.map((m) => ({
          label: m.name.slice(0, 3),
          value: netChipText(m.keptCents).replace('+', ''),
          size: sized(m.keptCents, tallest),
          projected: m.projected,
        })),
      },
      {
        kind: 'table',
        head: ['Month', 'In', 'Out', 'Kept', 'Note'],
        rows: review.months.map((m) => ({
          cells: [
            m.projected ? `${m.name} (projected)` : m.name,
            whole(m.moneyInCents),
            whole(m.moneyOutCents),
            whole(m.keptCents),
            m.note ?? '',
          ],
        })),
      },
    ],
  };
}

function highlights(review: YearReview): PdfSection {
  const colors = { good: tokens.primary, warning: tokens.expense, plain: tokens.muted };
  return {
    key: 'highlights',
    title: 'Highlights',
    blocks: [
      {
        kind: 'figures',
        items: highlightCards(review).map((card) => ({
          label: card.title,
          value: card.value,
          notes: [card.text],
          color: colors[card.tone],
        })),
      },
    ],
  };
}

function investment({ investment, comparedWith }: YearReview): PdfSection {
  const against = comparedWith === null ? [] : [`vs ${comparedWith}`];
  return {
    key: 'investment',
    title: 'Investment income',
    blocks: [
      {
        kind: 'figures',
        items: [{ label: 'Total', value: whole(investment.totalCents), notes: [] }],
      },
      {
        kind: 'table',
        head: ['By type', 'Total', ...against],
        rows: investment.byType.map((type) => ({
          cells: [
            TYPE_LABELS[type.type],
            whole(type.cents),
            ...(type.change === null ? [] : [changeText(type.change)]),
          ],
          color: TYPE_COLORS[type.type],
        })),
      },
      {
        kind: 'table',
        head: ['Where it went', 'Total', 'Share'],
        rows: investment.byBucket.map((share) => ({
          cells: [BUCKET_LABELS[share.bucket], whole(share.cents), percent(share.pct)],
          color: BUCKET_COLORS[share.bucket],
        })),
      },
      { kind: 'text', text: 'Uses the splits saved for each month.', help: true },
    ],
  };
}

function covered(review: YearReview): PdfSection {
  const { movedCents, first, latest, trend } = review.covered;
  const boxes = [first, ...(latest !== null && latest.ym !== first?.ym ? [latest] : [])].flatMap(
    (at) =>
      at === null
        ? []
        : [
            {
              label: at.name,
              value: percent(at.pct),
              notes: [`${at.fullCount} of ${at.count} bills fully covered`],
            },
          ],
  );
  const names = new Map(review.months.map((m) => [m.ym, m.name]));
  const largest = Math.max(0, ...trend.map((t) => t.pct ?? 0));
  const sentence = coverageText(review);
  return {
    key: 'covered',
    title: 'Bills covered by investment income',
    blocks: [
      { kind: 'text', text: COVERED_HELP, help: true },
      {
        kind: 'figures',
        items: [
          {
            label: 'Moved to checking for bills',
            value: whole(movedCents),
            notes: ['Over the whole year'],
          },
          ...boxes,
        ],
      },
      {
        kind: 'bars',
        bars: trend.map((month) => ({
          label: names.get(month.ym)?.slice(0, 3) ?? '·',
          value: month.pct === null ? '' : `${month.pct}%`,
          size: sized(month.pct ?? 0, largest),
          projected: month.projected,
        })),
      },
      ...(trend.some((month) => month.projected)
        ? [{ kind: 'text' as const, text: 'Dashed bars are projected.', help: true }]
        : []),
      ...(sentence === null ? [] : [{ kind: 'text' as const, text: sentence }]),
    ],
  };
}

function spending({ spending, comparedWith }: YearReview): PdfSection {
  const against = comparedWith === null ? [] : [`vs ${comparedWith}`];
  return {
    key: 'spending',
    title: 'Where the money went',
    blocks: [
      {
        kind: 'figures',
        items: [{ label: 'Total', value: whole(spending.totalCents), notes: [] }],
      },
      {
        kind: 'table',
        head: ['Category', 'Total', 'Share', ...against],
        rows: spending.rows.map((row) => ({
          cells: [
            row.name,
            whole(row.cents),
            percent(row.sharePct),
            ...(row.change === null || comparedWith === null ? [] : [changeText(row.change)]),
          ],
          color:
            row.colorIndex !== null
              ? (categoryColors[row.colorIndex] ?? tokens.muted)
              : row.key === 'one-time'
                ? tokens.expense
                : tokens.checkingBucket,
        })),
      },
    ],
  };
}

function balances({ balances, preview }: YearReview): PdfSection {
  const { rows, owed, overall } = balances;
  const table = [
    ...rows.map((row) => ({
      cells: [
        row.name,
        row.startCents === null ? NO_JANUARY : whole(row.startCents),
        row.endCents === null ? '–' : whole(row.endCents),
        row.changeCents === null ? '' : moved(row.changeCents),
      ],
    })),
    ...(owed === null
      ? []
      : [
          {
            cells: [
              'Credit cards owed',
              owed.startCents === null ? NO_DECEMBER_CARDS : whole(-owed.startCents),
              whole(-owed.endCents),
              owed.lessCents === null ? '' : owedChange(owed.lessCents),
            ],
          },
        ]),
  ];
  const end = preview ? 'Today' : 'December 31';
  return {
    key: 'balances',
    title: 'Your balances, start to finish',
    blocks:
      table.length === 0
        ? [{ kind: 'text', text: NO_BALANCES, help: true }]
        : [
            { kind: 'table', head: ['Account', 'January 1', end, 'Change'], rows: table },
            ...(overall === null
              ? []
              : [
                  {
                    kind: 'text' as const,
                    text: `Overall ${moved(overall.changeCents)} · from ${whole(overall.startCents)} to ${whole(overall.endCents)}`,
                  },
                ]),
          ],
  };
}

function nextYear({ year }: YearReview, steps: NextYearStep[]): PdfSection {
  return {
    key: 'next-year',
    title: `Getting ready for ${year + 1}`,
    blocks: [
      { kind: 'text', text: `Based on how ${year} went`, help: true },
      {
        kind: 'figures',
        items: steps.map((step) => ({ label: step.title, notes: [step.text] })),
      },
    ],
  };
}

/** Spec §5.12 "Download PDF": the whole review as words and numbers, ready to lay out. */
export function pdfContent(data: YearReviewPageData): PdfContent {
  const review = yearReview(data);
  const canStart = data.toStart?.to === `${review.year + 1}-01`;
  const steps = nextYearSteps(review, data.today, canStart);
  return {
    fileName: `within-means-${review.year}-review${review.preview ? '-preview' : ''}.pdf`,
    title: `Your ${review.year} in review`,
    previewText: review.previewText,
    watermark: review.preview ? 'Preview' : null,
    sections: [
      verdict(review),
      totals(review),
      months(review),
      highlights(review),
      investment(review),
      covered(review),
      spending(review),
      balances(review),
      ...(steps.length === 0 ? [] : [nextYear(review, steps)]),
    ],
  };
}
