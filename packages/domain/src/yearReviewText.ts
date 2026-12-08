import type { YearReview } from './yearReview';

export interface HighlightCard {
  key: 'best' | 'toughest' | 'investment' | 'category';
  title: string;
  value: string;
  text: string;
  tone: 'good' | 'warning' | 'plain';
}

export interface NextYearStep {
  key: 'splits' | 'estimates' | 'one-time' | 'start';
  title: string;
  text: string;
}

export function highlightCards(review: YearReview): HighlightCard[] {
  throw new Error(`not implemented ${review.year}`);
}

export function coverageText(review: YearReview): string | null {
  throw new Error(`not implemented ${review.year}`);
}

export function nextYearSteps(review: YearReview, today: string): NextYearStep[] {
  throw new Error(`not implemented ${review.year} ${today}`);
}
