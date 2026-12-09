/**
 * The Investment income page on fixed data (today = Wed Nov 18, 2026), for the browser test of the
 * phone's "Log income" and "Money moves" screens. Not part of the app: no sign-in, no API. `pnpm e2e:local` builds and
 * serves it.
 */
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/fraunces/600.css';
import type { DividendItem } from '@withinmeans/domain';
import { createRoot } from 'react-dom/client';
import { IncomePage } from '../src/pages/IncomePage';
import { WeeklyAllocationPage } from '../src/pages/WeeklyAllocationPage';
import { novemberIncome } from '../src/pages/incomeFixture';
import { incomeStub } from '../src/pages/incomeStub';
import type { IncomeClient } from '../src/pages/investing/types';
import { RoleProvider } from '../src/permissions';
import { Shell } from '../src/shell/Shell';
import '../src/styles.css';
import { tokensToCss } from '../src/theme/tokens';

const tokenStyle = document.createElement('style');
tokenStyle.textContent = `:root {\n${tokensToCss()}\n}`;
document.head.appendChild(tokenStyle);

const strc = (date: string, amountCents: number): DividendItem => ({
  id: date,
  ticker: 'STRC',
  date,
  amountCents,
  incomeType: 'weekly',
});

let payments: DividendItem[] = [
  ...novemberIncome.payments.filter((p) => p.ticker !== 'STRC'),
  strc('2026-11-16', 410),
  strc('2026-11-17', 416),
];

let moves = novemberIncome.moves;

const client: IncomeClient = {
  ...incomeStub,
  incomePage: { query: () => Promise.resolve({ ...novemberIncome, payments, moves }) },
  checkOffMove: {
    // Savings only: what the browser test ticks.
    mutate: ({ week, bucket, movedCents = 7_176 }) => {
      moves = [...moves, { week, bucket, movedCents }];
      return Promise.resolve({});
    },
  },
  logDividend: {
    mutate: ({ date, amountCents }) => {
      payments = [...payments, strc(date, amountCents)];
      return Promise.resolve({});
    },
  },
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <RoleProvider role="owner">
    {/* `?weekly`: the Weekly allocation page (F-02). */}
    {new URLSearchParams(location.search).has('weekly') ? (
      <Shell route="weekly-allocation" onNavigate={() => {}}>
        <WeeklyAllocationPage client={client} />
      </Shell>
    ) : (
      <Shell route="investment-income" onNavigate={() => {}}>
        <IncomePage client={client} initialTab="weekly" />
      </Shell>
    )}
  </RoleProvider>,
);
