import {
  dueSoon,
  dueWhenText,
  formatMoney,
  weekSummaryText,
  type DueItem,
  type ForecastData,
} from '@withinmeans/domain';
import { useId, useState } from 'react';
import { GENERIC_ERROR } from '../../auth/errors';
import { useCan } from '../../permissions';
import type { Route } from '../../shell/Shell';
import { Messages } from '../investing/Messages';
import { useAct } from '../investing/useAct';
import { ReceivedForm } from '../paychecks/ReceivedForm';
import { ForecastLine } from './ForecastLine';
import type { WeekClient, WeekData } from './types';

export interface ThisWeekProps {
  /** Null when it could not be loaded. */
  week: WeekData | null;
  /** Undefined while loading; null when it could not be loaded. */
  forecast: ForecastData | null | undefined;
  client: WeekClient;
  onNavigate: (route: Route) => void;
  reload: () => Promise<void>;
}

/** The letter in each row's badge (design/Main.png). */
const BADGES: Record<DueItem['kind'], string> = {
  bill: 'B',
  card: 'C',
  statement: 'S',
  paycheck: 'P',
  moves: 'M',
  option: 'O',
  cushion: '!',
  balances: 'A',
};

/** Spec §5.13: what is due in the next 7 days, each with its action. */
export function ThisWeek({ week, forecast, client, onNavigate, reload }: ThisWeekProps) {
  const id = useId();
  const can = useCan();
  const { act, saving, problem, setProblem, notice } = useAct(reload);
  /** The paycheck whose "Mark received" form is open. */
  const [receiving, setReceiving] = useState<string | null>(null);

  if (week === null) {
    return (
      <section className="card week" aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`}>This week</h2>
        <p role="alert" className="error">
          {GENERIC_ERROR}
        </p>
      </section>
    );
  }
  const { today } = week;
  const items = dueSoon({ ...week, forecast: forecast ?? null }, today);

  const actionFor = (item: DueItem) => {
    const { action, title } = item;
    if (action === null) return null;
    const button = (label: string, text: string, onClick: () => void) => (
      <button
        type="button"
        className="button button-quiet"
        aria-label={label}
        disabled={saving}
        onClick={onClick}
      >
        {text}
      </button>
    );
    if (action.type === 'open') {
      return button(`Open ${title}`, 'Open', () => onNavigate(action.to));
    }
    if (!can.write) return null;
    switch (action.type) {
      case 'enter-balance':
        return button(`Enter balance for ${title}`, 'Enter balance', () => onNavigate(action.to));
      case 'receive':
        return button(`Mark ${title} received`, 'Mark received', () => {
          setProblem(null);
          setReceiving(action.id);
        });
      case 'pay-bill':
        return button(`Mark ${title} paid`, 'Mark paid', () => {
          void act(() => client.setBillPaid.mutate({ id: action.id, paid: true }));
        });
      case 'pay-card': {
        const { cardId, ym, paidCents } = action;
        return button(`Mark ${title} paid`, 'Mark paid', () => {
          void act(() => client.markCardPaid.mutate({ cardId, ym, paidCents }));
        });
      }
    }
  };

  const received = (item: DueItem) => {
    const { action } = item;
    if (action?.type !== 'receive' || action.id !== receiving || !can.write) return null;
    return (
      <ReceivedForm
        pay={{ expectedCents: action.expectedCents, expectedDate: action.receivedDate }}
        saving={saving}
        onProblem={setProblem}
        onCancel={() => {
          setProblem(null);
          setReceiving(null);
        }}
        onSave={async (value) => {
          const id = action.id;
          if (await act(() => client.markPaycheckReceived.mutate({ id, ...value }))) {
            setReceiving(null);
          }
        }}
      />
    );
  };

  return (
    <section className="card week" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>This week</h2>
      <p className="help">{weekSummaryText(items, today)}</p>
      {forecast != null && <ForecastLine data={forecast} onNavigate={onNavigate} />}
      <Messages problem={problem} notice={notice} />
      {items.length === 0 ? (
        // The forecast can still add a warning, so wait for it before saying so.
        forecast !== undefined && <p className="week-clear">Nothing due this week</p>
      ) : (
        <ul className="week-list">
          {items.map((item) => (
            <li key={item.key} className={item.overdue ? 'week-row week-overdue' : 'week-row'}>
              <span className="week-when">{dueWhenText(item, today)}</span>
              <span className={`week-badge week-badge-${item.kind}`} aria-hidden="true">
                {BADGES[item.kind]}
              </span>
              <span className="week-what">
                <strong>{item.title}</strong>
                <small>{item.detail}</small>
              </span>
              <span className="week-amount">
                {item.amountCents === null ? '' : formatMoney(item.amountCents)}
              </span>
              <span className="week-action">{actionFor(item)}</span>
              {received(item)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
