import type { YearReviewPageData } from '@withinmeans/domain';

/** The call the Year in review makes. */
export interface YearReviewClient {
  yearReviewPage: { query: (input: { year?: number }) => Promise<YearReviewPageData> };
}
