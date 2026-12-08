/**
 * The Paychecks page on fixed data (today = Wed Nov 18, 2026), for the browser test of the phone's
 * "It landed" sheet. Not part of the app: no sign-in, no API. `pnpm e2e:local` builds and serves it.
 */
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/fraunces/600.css';
import { createRoot } from 'react-dom/client';
import { PaychecksPage } from '../src/pages/PaychecksPage';
import type { PageRow, PaychecksPageClient } from '../src/pages/paychecks/types';
import { paychecksPageStub } from '../src/pages/paychecksPageStub';
import { RoleProvider } from '../src/permissions';
import { Shell } from '../src/shell/Shell';
import '../src/styles.css';
import { tokensToCss } from '../src/theme/tokens';

const tokenStyle = document.createElement('style');
tokenStyle.textContent = `:root {\n${tokensToCss()}\n}`;
document.head.appendChild(tokenStyle);

const row = (id: string, expectedDate: string, receivedCents: number | null): PageRow => ({
  id,
  scheduleId: 's-main',
  scheduleName: 'Main job',
  accountName: 'Everyday checking',
  expectedDate,
  expectedCents: 322_500,
  receivedDate: receivedCents === null ? null : expectedDate,
  receivedCents,
});

let paychecks = [row('p1', '2026-11-06', 327_218), row('p2', '2026-11-20', null)];

const set = (id: string, receivedCents: number | null, receivedDate: string | null) => {
  paychecks = paychecks.map((p) => (p.id === id ? { ...p, receivedCents, receivedDate } : p));
  return Promise.resolve({});
};

const client: PaychecksPageClient = {
  ...paychecksPageStub,
  paychecksPage: {
    query: () =>
      Promise.resolve({
        today: '2026-11-18',
        ym: '2026-11',
        status: 'open',
        checkingMovedCents: 35_805,
        paychecks,
        schedules: [
          {
            id: 's-main',
            name: 'Main job',
            frequency: 'biweekly',
            anchorDate: '2026-11-06',
            semimonthlyDays: null,
            usualCents: 322_500,
            accountId: 'a-checking',
            accountName: 'Everyday checking',
            endedOn: null,
            averageCents: 327_218,
            lastReceivedCents: 327_218,
          },
        ],
        accounts: [],
      }),
  },
  markPaycheckReceived: {
    mutate: ({ id, receivedCents, receivedDate }) => set(id, receivedCents, receivedDate),
  },
  unmarkPaycheckReceived: { mutate: ({ id }) => set(id, null, null) },
  otherIncome: {
    query: () =>
      Promise.resolve({
        today: '2026-11-18',
        ym: '2026-11',
        entries: [],
        recent: [],
        accounts: [],
      }),
  },
  addOtherIncome: { mutate: () => Promise.resolve({}) },
  removeOtherIncome: { mutate: () => Promise.resolve({}) },
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <RoleProvider role="owner">
    <Shell route="paychecks" onNavigate={() => {}}>
      <PaychecksPage client={client} />
    </Shell>
  </RoleProvider>,
);
