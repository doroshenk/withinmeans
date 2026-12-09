import type { Route } from '../shell/Shell';
import type { IncomeClient } from './investing/types';

export interface WeeklyAllocationPageProps {
  client: IncomeClient;
  onNavigate?: (route: Route) => void;
  initialYm?: string;
  initialMoves?: boolean;
}

/** F-02: the weekly money moves on a screen of their own. Not implemented yet. */
export function WeeklyAllocationPage(_props: WeeklyAllocationPageProps): never {
  throw new Error('not implemented');
}
