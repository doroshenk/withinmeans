import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  AcceptInviteInput,
  InvitePartnerInput,
  QuickAddSection,
  SignUpInput,
  WrapUpChoices,
} from '@withinmeans/domain';
import type { AuthClient } from './auth/types';
import { Accept, type InviteDetails } from './pages/Accept';
import { AuthLayout } from './pages/AuthLayout';
import { ConfirmEmail } from './pages/ConfirmEmail';
import type { AccountsPageCalls, BalancesClient, ForecastClient } from './pages/accounts/types';
import { AccountsPage } from './pages/AccountsPage';
import { AllocationPage } from './pages/AllocationPage';
import type { AllocationClient } from './pages/allocation/types';
import { BillsPage } from './pages/BillsPage';
import type { BillsPageClient } from './pages/bills/types';
import { ForgotPassword } from './pages/ForgotPassword';
import { Hello, type HelloProps } from './pages/Hello';
import { IncomePage } from './pages/IncomePage';
import type { IncomeClient } from './pages/investing/types';
import { MemberScreen } from './pages/MemberScreen';
import { WeeklyAllocationPage } from './pages/WeeklyAllocationPage';
import { PaychecksPage } from './pages/PaychecksPage';
import type { PaychecksPageClient } from './pages/paychecks/types';
import { RecurringPage, type RecurringClient } from './pages/RecurringPage';
import { SignIn } from './pages/SignIn';
import { SetupPage } from './pages/SetupPage';
import type { SetupClient } from './pages/SetupWizard';
import { SignUp, type PendingInvite } from './pages/SignUp';
import { TwoFactor } from './pages/TwoFactor';
import type { StartMonthClient } from './pages/startMonth/types';
import { StartMonthPage } from './pages/StartMonthPage';
import type { YearReviewClient } from './pages/yearReview/types';
import { YearReviewPage } from './pages/YearReviewPage';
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
        <ConfirmEmail
          email={sessionAddress}
          sendCode={auth.sendEmailCode}
          confirm={auth.confirmEmail}
          onConfirmed={() => setView('hello')}
          onSignOut={signOut}
          sendOnOpen={freshSignIn}
        />
      </AuthLayout>
    );
  }
  if (view === 'two-factor' && auth.twoFactor) {
    return (
      <AuthLayout>
        <TwoFactor
          twoFactor={auth.twoFactor}
          email={sessionAddress}
          onBack={() => setView('hello')}
        />
      </AuthLayout>
    );
  }
  if (view === 'accept' && token !== undefined) {
    return (
      <Accept
        auth={auth}
        token={token}
        inviteDetails={(input) => client.inviteDetails.query(input)}
        acceptInvite={(input) => client.acceptInvite.mutate(input)}
        onSignedIn={onSignedIn}
        onShowSignIn={() => setView('sign-in')}
      />
    );
  }
  if (view === 'sign-up') {
    return (
      <SignUp
        auth={auth}
        signUp={(input) => client.signUp.mutate(input)}
        invitePartner={(input) => client.invitePartner.mutate(input)}
        resendInvite={(input) => client.resendInvite.mutate(input)}
        onSignedIn={onSignedIn}
        onShowSignIn={() => setView('sign-in')}
      />
    );
  }
  if (view === 'setup') {
    return <SetupPage client={client} onExit={() => setView('hello')} {...account} />;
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
            onNavigate={(route, ym) => (ym === undefined ? navigate(route) : viewEntry(route, ym))}
          />
        )}
      </MemberScreen>,
    );
  }
  if (view === 'forgot') return <ForgotPassword auth={auth} onBack={() => setView('sign-in')} />;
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
