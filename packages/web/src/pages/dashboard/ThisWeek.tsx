import {
  caughtUpText,
  dueSoon,
  dueWhenText,
  formatMoney,
  needYouText,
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
import { FormSheet } from '../../shell/FormSheet';

export interface ThisWeekProps {
  /** Null when it could not be loaded. */
  week: WeekData | null;
  /** Undefined while loading; null when it could not be loaded. */
  forecast: ForecastData | null | undefined;
  client: WeekClient;
  onNavigate: (route: Route) => void;
  reload: () => Promise<void>;
  /** The phone Home's layout: short buttons, and the forecast line sits above the list. */
  phone?: boolean;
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

/** The phone rows have room for one word (design/Phone.png). */
const PHONE_LABELS = { open: 'Open →', receive: 'Received', pay: 'Paid' };
const LABELS = { open: 'Open', receive: 'Mark received', pay: 'Mark paid' };

/** Spec §5.13: what is due in the next 7 days, each with its action. */
export function ThisWeek({
  week,
  forecast,
  client,
  onNavigate,
  reload,
  phone = false,
}: ThisWeekProps) {
  const id = useId();
  const can = useCan();
  const { act, saving, problem, setProblem, notice } = useAct(reload);
  /** The paycheck whose "Mark received" form is open. */
  const [receiving, setReceiving] = useState<string | null>(null);

  const words = phone ? PHONE_LABELS : LABELS;
  const box = phone ? 'week week-phone' : 'card week';

  if (week === null) {
    return (
      <section className={box} aria-labelledby={`${id}-title`}>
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
      // The phone has a screen of its own for the week's moves (spec §6.15).
      const to = phone && item.kind === 'moves' ? 'money-moves' : action.to;
      return button(`Open ${title}`, words.open, () => onNavigate(to));
    }
    if (!can.write) return null;
    switch (action.type) {
      case 'enter-balance':
        return button(`Enter balance for ${title}`, 'Enter balance', () => onNavigate(action.to));
      case 'receive':
        return button(`Mark ${title} received`, words.receive, () => {
          setProblem(null);
          setReceiving(action.id);
        });
      case 'pay-bill':
        return button(`Mark ${title} paid`, words.pay, () => {
          void act(() => client.setBillPaid.mutate({ id: action.id, paid: true }));
        });
      case 'pay-card': {
        const { cardId, ym, paidCents } = action;
        return button(`Mark ${title} paid`, words.pay, () => {
          void act(() => client.markCardPaid.mutate({ cardId, ym, paidCents }));
        });
      }
    }
  };

  const received = (item: DueItem) => {
    const { action } = item;
    if (action?.type !== 'receive' || action.id !== receiving || !can.write) return null;
    const cancel = () => {
      setProblem(null);
      setReceiving(null);
    };
    return (
      <FormSheet
        title={`Mark ${item.title} received`}
        saving={saving}
        problem={problem}
        onClose={cancel}
      >
        <ReceivedForm
          pay={{ expectedCents: action.expectedCents, expectedDate: action.receivedDate }}
          saving={saving}
          onProblem={setProblem}
          onCancel={cancel}
          onSave={async (value) => {
            const id = action.id;
            if (await act(() => client.markPaycheckReceived.mutate({ id, ...value }))) {
              setReceiving(null);
            }
          }}
        />
      </FormSheet>
    );
  };

  const amount = (item: DueItem) =>
    item.amountCents === null ? '' : formatMoney(item.amountCents);
  const badge = (item: DueItem) => (
    <span className={`week-badge week-badge-${item.kind}`} aria-hidden="true">
      {BADGES[item.kind]}
    </span>
  );

  const row = (item: DueItem) => {
    const when = dueWhenText(item, today);
    if (phone) {
      return (
        <>
          {badge(item)}
          <span className="week-what">
            <strong>{item.title}</strong>
            <small>{when === '' ? item.detail : `${when} · ${item.detail}`}</small>
          </span>
          <span className="week-side">
            <span className="week-amount">{amount(item)}</span>
            {actionFor(item)}
          </span>
        </>
      );
    }
    return (
      <>
        <span className="week-when">{when}</span>
        {badge(item)}
        <span className="week-what">
          <strong>{item.title}</strong>
          <small>{item.detail}</small>
        </span>
        <span className="week-amount">{amount(item)}</span>
        <span className="week-action">{actionFor(item)}</span>
      </>
    );
  };

  return (
    <section className={box} aria-labelledby={`${id}-title`}>
      {phone ? (
        <div className="week-head">
          <h2 id={`${id}-title`}>This week</h2>
          <span className="help">{needYouText(items)}</span>
        </div>
      ) : (
        <>
          <h2 id={`${id}-title`}>This week</h2>
          <p className="help">{weekSummaryText(items, today)}</p>
          {forecast != null && <ForecastLine data={forecast} onNavigate={onNavigate} />}
        </>
      )}
      <Messages problem={problem} notice={notice} />
      {items.length === 0 ? (
        // The forecast can still add a warning, so wait for it before saying so.
        forecast !== undefined && (
          <div className="week-clear">
            <p>
              <strong>Nothing due this week</strong>
            </p>
            <p>{caughtUpText(today)}</p>
          </div>
        )
      ) : (
        <ul className="week-list">
          {items.map((item) => (
            <li key={item.key} className={item.overdue ? 'week-row week-overdue' : 'week-row'}>
              {row(item)}
              {received(item)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
