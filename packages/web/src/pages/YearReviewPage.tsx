import type { Route } from '../shell/Shell';
import type { YearReviewClient } from './yearReview/types';

export interface YearReviewPageProps {
  client: YearReviewClient;
  /** A link asked for another page. */
  onNavigate?: (route: Route) => void;
}

/** Spec §6.11: the Year in review. */
export function YearReviewPage(_props: YearReviewPageProps) {
  return <p>not implemented</p>;
}
