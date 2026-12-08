import type { Route } from '../shell/Shell';
import type { StartMonthClient } from './startMonth/types';

export interface StartMonthPageProps {
  client: StartMonthClient;
  onNavigate?: (route: Route) => void;
}

export function StartMonthPage(_props: StartMonthPageProps) {
  return <main className="page" />;
}
