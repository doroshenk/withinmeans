import { useState, type ReactNode } from 'react';
import { useCan } from '../permissions';
import { MovesCardPanel } from './movesCard';
import { useQuickAdd } from './quickAdd/context';
import { QuickAddDialog } from './quickAdd/QuickAddDialog';
import { useInstallPrompt } from './useInstallPrompt';
import { PHONE_QUERY, useMediaQuery } from './useMediaQuery';

export type Route =
  | 'dashboard'
  | 'start-month'
  | 'bills'
  | 'recurring'
  | 'paychecks'
  | 'accounts'
  | 'investment-income'
  /** F-02: the weekly money moves and prices. */
  | 'weekly-allocation'
  /** Weekly allocation, opened on the phone's Money moves screen (F-02). */
  | 'money-moves'
  | 'allocation'
  | 'year-in-review'
  /** The Year in review, opened on the year before this one. */
  | 'last-year-in-review';

export interface ShellProps {
  route: Route;
  onNavigate: (route: Route) => void;
  children: ReactNode;
}

/** Spec §6 intro, in this order. */
const NAV: { route: Route; label: string }[] = [
  { route: 'dashboard', label: 'Dashboard' },
  { route: 'bills', label: 'Bills & cash flow' },
  { route: 'paychecks', label: 'Paychecks & income' },
  { route: 'investment-income', label: 'Investment income' },
  { route: 'weekly-allocation', label: 'Weekly allocation' },
  { route: 'recurring', label: 'Recurring bills' },
  { route: 'accounts', label: 'Accounts' },
  { route: 'allocation', label: 'Allocation settings' },
];

/** Spec §6.15: what the phone's More tab holds. */
const MORE: { route: Route; label: string }[] = [
  { route: 'paychecks', label: 'Paychecks' },
  // F-02: straight to the phone's Money moves screen.
  { route: 'money-moves', label: 'Weekly allocation' },
  { route: 'recurring', label: 'Recurring bills' },
  { route: 'accounts', label: 'Accounts' },
  { route: 'allocation', label: 'Allocation settings' },
  { route: 'year-in-review', label: 'Year in review' },
];

/** The responsive frame: sidebar from 768px up, tab bar below. */
export function Shell({ route, onNavigate, children }: ShellProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  const can = useCan();
  const quickAdd = useQuickAdd();
  const [adding, setAdding] = useState(false);
  const { install } = useInstallPrompt();
  const nav = { route, onNavigate, onAdd: () => setAdding(true), install };
  return (
    <div className="shell">
      {phone ? null : <Sidebar {...nav} />}
      <div className="shell-main">{children}</div>
      {phone ? <TabBar {...nav} /> : null}
      {adding && can.write && quickAdd !== null && (
        <QuickAddDialog quickAdd={quickAdd} onClose={() => setAdding(false)} />
      )}
    </div>
  );
}

type NavProps = Pick<ShellProps, 'route' | 'onNavigate'> & {
  onAdd: () => void;
  /** Undefined until the browser offers to install the app. */
  install: (() => void) | undefined;
};

function Sidebar({ route, onNavigate, onAdd, install }: NavProps) {
  const can = useCan();
  // The Year in review is reached from the dashboard, and has no link of its own here.
  const shown = route === 'year-in-review' ? 'dashboard' : route;
  return (
    <aside className="sidebar">
      <p className="brand">Within Means</p>
      {can.write && (
        <button type="button" className="button" onClick={onAdd}>
          + Add
        </button>
      )}
      <nav aria-label="Main">
        <ul>
          {NAV.map((item) => (
            <li key={item.route}>
              <a
                href={`/${item.route}`}
                className="nav-link"
                aria-current={item.route === shown ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate(item.route);
                }}
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <MovesCardPanel route={route} onNavigate={onNavigate} />
      {install && (
        <button type="button" className="button button-quiet install-app" onClick={install}>
          Install app
        </button>
      )}
    </aside>
  );
}

function TabBar({ route, onNavigate, onAdd, install }: NavProps) {
  const can = useCan();
  const [moreOpen, setMoreOpen] = useState(false);
  const go = (to: Route) => {
    setMoreOpen(false);
    onNavigate(to);
  };
  const tab = (to: Route, label: string) => (
    <button
      type="button"
      className="tab"
      aria-current={to === route ? 'page' : undefined}
      onClick={() => go(to)}
    >
      {label}
    </button>
  );
  return (
    <>
      {moreOpen && (
        <div role="menu" aria-label="More" className="more-menu">
          {MORE.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className="more-item"
              onClick={() => go(item.route)}
            >
              {item.label}
            </button>
          ))}
          {install && (
            <button
              type="button"
              role="menuitem"
              className="more-item"
              onClick={() => {
                setMoreOpen(false);
                install();
              }}
            >
              Install app
            </button>
          )}
        </div>
      )}
      <nav aria-label="Tabs" className="tab-bar">
        {tab('dashboard', 'Home')}
        {tab('bills', 'Bills')}
        {can.write && (
          <button
            type="button"
            className="tab-add"
            aria-label="Add"
            onClick={() => {
              setMoreOpen(false);
              onAdd();
            }}
          >
            <span aria-hidden="true">+</span>
          </button>
        )}
        {tab('investment-income', 'Income')}
        <button
          type="button"
          className="tab"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((open) => !open)}
        >
          More
        </button>
      </nav>
    </>
  );
}
