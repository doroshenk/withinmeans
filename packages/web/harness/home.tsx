/**
 * The Home screen on fixed data (today = Wed Nov 18, 2026), for the browser test at phone width. Not
 * part of the app: no sign-in, no API. Marking something takes it off the list. `pnpm e2e:local`
 * builds and serves it.
 */
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/fraunces/600.css';
import { createRoot } from 'react-dom/client';
import { DashboardPage } from '../src/pages/DashboardPage';
import type { DashboardClient, WeekData } from '../src/pages/dashboard/types';
import { dashboard2026 } from '../src/pages/dashboardFixture';
import { emptyDashboard } from '../src/pages/dashboardStub';
import { seededForecast } from '../src/pages/forecastStub';
import { emptyWeek } from '../src/pages/weekStub';
import { RoleProvider } from '../src/permissions';
import { Shell } from '../src/shell/Shell';
import '../src/styles.css';
import { tokensToCss } from '../src/theme/tokens';

const tokenStyle = document.createElement('style');
tokenStyle.textContent = `:root {\n${tokensToCss()}\n}`;
document.head.appendChild(tokenStyle);

const bill = (id: string, name: string, dueDate: string, amountCents: number, autopay = false) => ({
  id,
  name,
  dueDate,
  amountCents,
  kind: 'recurring' as const,
  autopay,
});

let week: WeekData = {
  ...emptyWeek,
  bills: [
    bill('b1', 'Water & sewer', '2026-11-18', 6_800),
    bill('b2', 'Lawn supplies', '2026-11-21', 4_500),
    bill('b3', 'Streaming', '2026-11-22', 3_600, true),
  ],
  paychecks: [{ id: 'p1', name: 'Main job', expectedDate: '2026-11-20', expectedCents: 322_500 }],
  cards: [{ cardId: 'gas', name: 'Gas card', statementDay: null, enteredYms: [] }],
};

/** `?first`: the first month, set up with nothing recorded yet. */
const first = new URLSearchParams(location.search).has('first');
const firstMonth = {
  ...emptyDashboard,
  months: emptyDashboard.months.map((month, i) =>
    i === 10
      ? {
          ...month,
          status: 'open' as const,
          paychecks: [{ expectedCents: 322_500, receivedCents: null }],
        }
      : month,
  ),
};

const client: DashboardClient = {
  setupProgress: {
    query: () =>
      Promise.resolve([
        { step: 7, status: 'skipped' as const },
        { step: 9, status: 'done' as const },
      ]),
  },
  dashboardPage: { query: () => Promise.resolve(first ? firstMonth : dashboard2026) },
  forecastPage: { query: () => Promise.resolve(seededForecast) },
  weekPage: { query: () => Promise.resolve(week) },
  setBillPaid: {
    mutate: ({ id }) => {
      week = { ...week, bills: week.bills.filter((b) => b.id !== id) };
      return Promise.resolve({});
    },
  },
  markCardPaid: { mutate: () => Promise.resolve({}) },
  markPaycheckReceived: {
    mutate: ({ id }) => {
      week = { ...week, paychecks: week.paychecks.filter((p) => p.id !== id) };
      return Promise.resolve({});
    },
  },
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <RoleProvider role="owner">
    <Shell route="dashboard" onNavigate={() => {}}>
      <main className="hello">
        <DashboardPage client={client} name="Sam" />
      </main>
    </Shell>
  </RoleProvider>,
);
