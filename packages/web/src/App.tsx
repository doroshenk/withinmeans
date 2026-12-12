import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  AcceptInviteInput,
  InvitePartnerInput,
  QuickAddSection,
  SignUpInput,
  WrapUpChoices,
} from '@withinmeans/domain';
import type { AuthClient } from './auth/types';
import type { InviteDetails } from './pages/Accept';
import { AuthLayout } from './pages/AuthLayout';
import type { AccountsPageCalls, BalancesClient, ForecastClient } from './pages/accounts/types';
import type { AllocationClient } from './pages/allocation/types';
import type { BillsPageClient } from './pages/bills/types';
import { Hello, type HelloProps } from './pages/Hello';
import type { IncomeClient } from './pages/investing/types';
import { MemberScreen } from './pages/MemberScreen';
import type { PaychecksPageClient } from './pages/paychecks/types';
import type { RecurringClient } from './pages/RecurringPage';
import { SignIn } from './pages/SignIn';
import type { SetupClient } from './pages/SetupWizard';
import type { PendingInvite } from './pages/SignUp';
import type { StartMonthClient } from './pages/startMonth/types';
import type { YearReviewClient } from './pages/yearReview/types';
import { MovesProvider } from './shell/movesCard';
import { QuickAddProvider } from './shell/quickAdd/context';
import type { Route } from './shell/Shell';

export interface AppProps {
  auth: AuthClient;
  /** Builds the API client; injected so tests can supply a fake. */
  createClient: (auth: AuthClient) => HelloProps['client'] &
    SetupClient &
    AllocationClient &
    RecurringClient &
    BillsPageClient &
    PaychecksPageClient &
    IncomeClient &
    BalancesClient &
    ForecastClient &
    StartMonthClient &
    YearReviewClient &
    Pick<AccountsPageCalls, 'accountsSummary'> & {
      signUp: { mutate: (input: SignUpInput) => Promise<unknown> };
      invitePartner: { mutate: (input: InvitePartnerInput) => Promise<PendingInvite> };
      resendInvite: { mutate: (input: { inviteId: string }) => Promise<PendingInvite> };
      inviteDetails: { query: (input: { token: string }) => Promise<InviteDetails> };
      acceptInvite: { mutate: (input: AcceptInviteInput) => Promise<unknown> };
    };
  /** The page address; injected so tests can open an invite link. Defaults to the browser's. */
  location?: { pathname: string; search: string };
}

// H-15: every page but the dashboard and sign-in is its own chunk, fetched the first time it opens,
// so the first load carries only what the first screen needs. `Loading` stands in meanwhile.
const Accept = lazy(() => import('./pages/Accept').then((m) => ({ default: m.Accept })));
const AccountsPage = lazy(() =>
  import('./pages/AccountsPage').then((m) => ({ default: m.AccountsPage })),
);
const AllocationPage = lazy(() =>
  import('./pages/AllocationPage').then((m) => ({ default: m.AllocationPage })),
);
const BillsPage = lazy(() => import('./pages/BillsPage').then((m) => ({ default: m.BillsPage })));
const ConfirmEmail = lazy(() =>
  import('./pages/ConfirmEmail').then((m) => ({ default: m.ConfirmEmail })),
);
const ForgotPassword = lazy(() =>
  import('./pages/ForgotPassword').then((m) => ({ default: m.ForgotPassword })),
);
const IncomePage = lazy(() =>
  import('./pages/IncomePage').then((m) => ({ default: m.IncomePage })),
);
const PaychecksPage = lazy(() =>
  import('./pages/PaychecksPage').then((m) => ({ default: m.PaychecksPage })),
);
const RecurringPage = lazy(() =>
  import('./pages/RecurringPage').then((m) => ({ default: m.RecurringPage })),
);
const SetupPage = lazy(() => import('./pages/SetupPage').then((m) => ({ default: m.SetupPage })));
const SignUp = lazy(() => import('./pages/SignUp').then((m) => ({ default: m.SignUp })));
const StartMonthPage = lazy(() =>
  import('./pages/StartMonthPage').then((m) => ({ default: m.StartMonthPage })),
);
const TwoFactor = lazy(() => import('./pages/TwoFactor').then((m) => ({ default: m.TwoFactor })));
const WeeklyAllocationPage = lazy(() =>
  import('./pages/WeeklyAllocationPage').then((m) => ({ default: m.WeeklyAllocationPage })),
);
const YearReviewPage = lazy(() =>
  import('./pages/YearReviewPage').then((m) => ({ default: m.YearReviewPage })),
);

/** What shows while a page's code arrives: never a blank screen. */
function Loading() {
  return <p role="status">Loading…</p>;
}

type View =
  | 'checking'
  /** H-01: signed in, but the email isn't confirmed yet. */
  | 'confirm-email'
  | 'forgot'
  | 'sign-in'
  | 'sign-up'
  | 'hello'
  /** H-09: the member's two-step sign-in settings. */
  | 'two-factor'
  | 'accept'
  | 'setup'
  | 'bills'
  | 'recurring'
  | 'paychecks'
  | 'accounts'
  | 'investment-income'
  | 'weekly-allocation'
  | 'allocation'
  | 'start-month'
  | 'year-in-review';

/** The pages that exist so far; later tickets add theirs. */
const PAGES: Partial<Record<Route, View>> = {
  dashboard: 'hello',
  bills: 'bills',
  recurring: 'recurring',
  paychecks: 'paychecks',
  accounts: 'accounts',
  'investment-income': 'investment-income',
  'weekly-allocation': 'weekly-allocation',
  // F-02: the phone's Money moves screen is the Weekly allocation page's.
  'money-moves': 'weekly-allocation',
  allocation: 'allocation',
  'start-month': 'start-month',
  'year-in-review': 'year-in-review',
  'last-year-in-review': 'year-in-review',
};

/** The secret from an invite link (`/accept?token=…`); undefined on any other page. */
function inviteToken(location: { pathname: string; search: string }): string | undefined {
  if (location.pathname !== '/accept') return undefined;
  return new URLSearchParams(location.search).get('token') ?? '';
}

export function App({ auth, createClient, location = window.location }: AppProps) {
  const token = inviteToken(location);
  const [view, setView] = useState<View>(token === undefined ? 'checking' : 'accept');
  const client = useMemo(() => createClient(auth), [auth, createClient]);

  /** H-01: a code is emailed as "Check your email" opens only right after signing in. */
  const [freshSignIn, setFreshSignIn] = useState(false);
  /** H-01: signed in; the app opens once the login's email is confirmed. */
  const signedIn = useCallback(
    async (fresh: boolean) => {
      const confirmed = auth.isEmailVerified === undefined || (await auth.isEmailVerified());
      setFreshSignIn(fresh);
      setView(confirmed ? 'hello' : 'confirm-email');
    },
    [auth],
  );
  const onSignedIn = () => void signedIn(true);

  // Already signed in (a saved session)? Go straight to the app.
  useEffect(() => {
    if (token !== undefined) return;
    void auth.getAccessToken().then((token) => (token ? signedIn(false) : setView('sign-in')));
  }, [auth, token, signedIn]);

  /** The session's email, for "Check your email" and the authenticator app's label. */
  const [sessionAddress, setSessionAddress] = useState<string>();
  useEffect(() => {
    if (view !== 'confirm-email' && view !== 'two-factor') return;
    let cancelled = false;
    void auth.getEmail?.().then((found) => !cancelled && setSessionAddress(found));
    return () => {
      cancelled = true;
    };
  }, [auth, view]);

  /** The month "View" in Quick Add, or a link to a month, asked for; `visit` remakes the page to show it. */
  const [target, setTarget] = useState<{
    ym: string | undefined;
    /** The Investment income tab. */
    section?: QuickAddSection | undefined;
    /** Open on the phone's Money moves screen. */
    moves?: boolean;
    /** Open the Year in review on last year. */
    previous?: boolean;
    visit: number;
  }>({ ym: undefined, visit: 0 });

  /** What has been chosen in the Start flow, kept until Start or sign-out. */
  const startChoices = useRef<WrapUpChoices>({});

  const navigate = useCallback((route: Route) => {
    if (route === 'last-year-in-review') {
      setTarget((now) => ({ ym: undefined, previous: true, visit: now.visit + 1 }));
      setView('year-in-review');
      return;
    }
    // A page opened at a "View" month is remade, so it goes back to this month.
    // Investment income and Weekly allocation are always remade: the sidebar's "Go to this week"
    // means this month.
    const remade = PAGES[route] === 'investment-income' || PAGES[route] === 'weekly-allocation';
    setTarget((now) =>
      now.ym === undefined && now.previous !== true && !remade
        ? now
        : { ym: undefined, moves: route === 'money-moves', visit: now.visit + 1 },
    );
    setView((current) => PAGES[route] ?? current);
  }, []);
  const viewEntry = useCallback((route: Route, ym?: string, section?: QuickAddSection) => {
    setTarget((now) => ({ ym, section, visit: now.visit + 1 }));
    setView((current) => PAGES[route] ?? current);
  }, []);
  const signOut = () => {
    auth.signOut();
    startChoices.current = {};
    setView('sign-in');
  };
  const sessionEmail = useCallback(() => auth.getEmail?.() ?? Promise.resolve(undefined), [auth]);
  const account = { onSignOut: signOut, sessionEmail };
  const withQuickAdd = (screen: ReactNode) => (
    <QuickAddProvider client={client} onView={viewEntry}>
      <MovesProvider client={client}>{screen}</MovesProvider>
    </QuickAddProvider>
  );

  if (view === 'checking') return <p role="status">Loading…</p>;
  if (view === 'confirm-email' && auth.sendEmailCode && auth.confirmEmail) {
    return (
      <AuthLayout>
        <Suspense fallback={<Loading />}>
          <ConfirmEmail
            email={sessionAddress}
            sendCode={auth.sendEmailCode}
            confirm={auth.confirmEmail}
            onConfirmed={() => setView('hello')}
            onSignOut={signOut}
            sendOnOpen={freshSignIn}
          />
        </Suspense>
      </AuthLayout>
    );
  }
  if (view === 'two-factor' && auth.twoFactor) {
    return (
      <AuthLayout>
        <Suspense fallback={<Loading />}>
          <TwoFactor
            twoFactor={auth.twoFactor}
            email={sessionAddress}
            onBack={() => setView('hello')}
          />
        </Suspense>
      </AuthLayout>
    );
  }
  if (view === 'accept' && token !== undefined) {
    return (
      <Suspense fallback={<Loading />}>
        <Accept
          auth={auth}
          token={token}
          inviteDetails={(input) => client.inviteDetails.query(input)}
          acceptInvite={(input) => client.acceptInvite.mutate(input)}
          onSignedIn={onSignedIn}
          onShowSignIn={() => setView('sign-in')}
        />
      </Suspense>
    );
  }
  if (view === 'sign-up') {
    return (
      <Suspense fallback={<Loading />}>
        <SignUp
          auth={auth}
          signUp={(input) => client.signUp.mutate(input)}
          invitePartner={(input) => client.invitePartner.mutate(input)}
          resendInvite={(input) => client.resendInvite.mutate(input)}
          onSignedIn={onSignedIn}
          onShowSignIn={() => setView('sign-in')}
        />
      </Suspense>
    );
  }
  if (view === 'setup') {
    return (
      <Suspense fallback={<Loading />}>
        <SetupPage client={client} onExit={() => setView('hello')} {...account} />
      </Suspense>
    );
  }
  if (
    view === 'bills' ||
    view === 'recurring' ||
    view === 'paychecks' ||
    view === 'accounts' ||
    view === 'investment-income' ||
    view === 'weekly-allocation' ||
    view === 'allocation' ||
    view === 'start-month' ||
    view === 'year-in-review'
  ) {
    const month = target.ym === undefined ? {} : { initialYm: target.ym };
    return withQuickAdd(
      <MemberScreen client={client} route={view} onNavigate={navigate} {...account}>
        <Suspense fallback={<Loading />}>
          {view === 'bills' && (
            <BillsPage
              key={target.visit}
              client={client}
              onNavigate={navigate}
              onViewMoves={(ym) => viewEntry('weekly-allocation', ym)}
              {...month}
            />
          )}
          {view === 'recurring' && <RecurringPage client={client} />}
          {view === 'paychecks' && <PaychecksPage key={target.visit} client={client} {...month} />}
          {view === 'accounts' && <AccountsPage client={client} />}
          {view === 'investment-income' && (
            <IncomePage
              key={target.visit}
              client={client}
              onNavigate={navigate}
              {...month}
              {...(target.section === undefined ? {} : { initialTab: target.section })}
            />
          )}
          {view === 'weekly-allocation' && (
            <WeeklyAllocationPage
              key={target.visit}
              client={client}
              onNavigate={navigate}
              {...month}
              initialMoves={target.moves ?? false}
            />
          )}
          {view === 'allocation' && <AllocationPage client={client} />}
          {view === 'year-in-review' && (
            <YearReviewPage
              key={target.visit}
              client={client}
              onNavigate={navigate}
              previous={target.previous ?? false}
            />
          )}
          {view === 'start-month' && (
            <StartMonthPage
              client={client}
              initialChoices={startChoices.current}
              onChoices={(choices) => (startChoices.current = choices)}
              onNavigate={(route, ym) =>
                ym === undefined ? navigate(route) : viewEntry(route, ym)
              }
            />
          )}
        </Suspense>
      </MemberScreen>,
    );
  }
  if (view === 'forgot') {
    return (
      <Suspense fallback={<Loading />}>
        <ForgotPassword auth={auth} onBack={() => setView('sign-in')} />
      </Suspense>
    );
  }
  if (view === 'sign-in') {
    return (
      <SignIn
        auth={auth}
        onSignedIn={onSignedIn}
        onShowSignUp={() => setView('sign-up')}
        onForgotPassword={() => setView('forgot')}
      />
    );
  }
  return withQuickAdd(
    <Hello
      client={client}
      onNavigate={navigate}
      onStartSetup={() => setView('setup')}
      onTwoFactor={auth.twoFactor ? () => setView('two-factor') : undefined}
      {...account}
    />,
  );
}
