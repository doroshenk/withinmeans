/**
 * The whole app on fixed data (today = Wed Nov 18, 2026), for the accessibility and touch-target
 * browser tests: every page can be opened with no sign-in and no API. Not part of the app.
 * `?signedout` starts on the sign-in page; `?empty` uses the empty data instead of the fixtures.
 * `pnpm e2e:local` builds and serves it.
 */
import '../src/jitless';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/fraunces/600.css';
import { createRoot } from 'react-dom/client';
import { App } from '../src/App';
import type { AuthClient } from '../src/auth/types';
import { accountsStub } from '../src/pages/accountsStub';
import { billsPageStub } from '../src/pages/billsPageStub';
import { cardsStub } from '../src/pages/cardsStub';
import { categoriesStub } from '../src/pages/categoriesStub';
import { dashboard2026 } from '../src/pages/dashboardFixture';
import { dashboardStub } from '../src/pages/dashboardStub';
import { holdingsStub } from '../src/pages/holdingsStub';
import { novemberIncome } from '../src/pages/incomeFixture';
import { incomeStub } from '../src/pages/incomeStub';
import { otherIncomeStub } from '../src/pages/otherIncomeStub';
import { paychecksPageStub } from '../src/pages/paychecksPageStub';
import { paychecksStub } from '../src/pages/paychecksStub';
import { recurringBillsStub } from '../src/pages/recurringBillsStub';
import { splitsStub } from '../src/pages/splitsStub';
import { startDecember } from '../src/pages/startMonthFixture';
import { startMonthStub } from '../src/pages/startMonthStub';
import { welcomeStub } from '../src/pages/welcomeStub';
import '../src/styles.css';
import { startUnderCsp } from '../src/csp';

// H-02: as in main.tsx, so the CSP browser test sees what the site does.
startUnderCsp(document);

const params = new URLSearchParams(location.search);
const signedOut = params.has('signedout');
const filled = !params.has('empty');
/** `?unconfirmed`: signed in, with the email not yet confirmed (H-01). */
const unconfirmed = params.has('unconfirmed');
/** `?nohousehold`: a login that is in no household (P2-15). */
const noHousehold = params.has('nohousehold');

const unused = () => Promise.reject(new Error('not used in this harness'));
const auth: AuthClient = {
  signIn: () => Promise.resolve(),
  signOut: () => {},
  forgotPassword: () => Promise.resolve(),
  resetPassword: () => Promise.resolve(),
  getAccessToken: () => Promise.resolve(signedOut ? undefined : 'token'),
  getEmail: () => Promise.resolve('sam@example.com'),
  isEmailVerified: () => Promise.resolve(!unconfirmed),
  sendEmailCode: () => Promise.resolve(),
  confirmEmail: () => Promise.resolve(),
  // H-09: off, so the two-step sign-in screen opens on its "Turn on" state.
  twoFactor: {
    status: () => Promise.resolve(false),
    start: unused,
    finish: unused,
    turnOff: unused,
  },
};

const client = {
  me: {
    query: () =>
      Promise.resolve({
        user: { name: 'Sam', email: 'sam@example.com' },
        household: noHousehold ? null : { name: 'The Examples', role: 'owner' as const },
      }),
  },
  exportData: { query: unused },
  signUp: { mutate: unused },
  invitePartner: { mutate: unused },
  resendInvite: { mutate: unused },
  inviteDetails: { query: unused },
  acceptInvite: { mutate: unused },
  ...accountsStub,
  ...cardsStub,
  ...categoriesStub,
  ...recurringBillsStub,
  ...otherIncomeStub,
  ...billsPageStub,
  ...paychecksPageStub,
  ...paychecksStub,
  ...welcomeStub,
  ...holdingsStub,
  ...splitsStub,
  ...incomeStub,
  ...dashboardStub,
  ...startMonthStub,
  setupProgress: { query: () => Promise.resolve([]) },
  saveSetupStep: { mutate: () => Promise.resolve({}) },
  ...(filled && {
    dashboardPage: {
      query: () =>
        Promise.resolve({ ...dashboard2026, toStart: { from: '2026-11', to: '2026-12' } }),
    },
    incomePage: { query: () => Promise.resolve(novemberIncome) },
    startMonthPage: {
      query: () => Promise.resolve({ today: '2026-11-18', start: startDecember }),
    },
  }),
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(<App auth={auth} createClient={() => client} />);
