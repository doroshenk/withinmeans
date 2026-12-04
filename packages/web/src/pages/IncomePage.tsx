import type { Route } from '../shell/Shell';
import type { IncomeClient } from './investing/types';

export interface IncomePageProps {
  client: IncomeClient;
  onNavigate?: (route: Route) => void;
  /** The month to open on ("YYYY-MM"); this month when not given. */
  initialYm?: string;
}

/** Spec §6.6: investment income and the month's money moves. */
export function IncomePage(_props: IncomePageProps) {
  return <main className="page">not implemented</main>;
}
