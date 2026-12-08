import type { YearReviewPageData } from '@withinmeans/domain';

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

/** Spec §5.12 "Download PDF": the whole review as words and numbers, ready to lay out. */
export function pdfContent(_data: YearReviewPageData): PdfContent {
  throw new Error('not implemented');
}
