import { formatMoney, type FirstMonthChecklist, type FirstMonthItem } from '@withinmeans/domain';
import { useId } from 'react';
import { useCan } from '../../permissions';
import type { Route } from '../../shell/Shell';
import { EmptyPreview } from '../EmptyPreview';
import { SectionState } from './SectionState';

/** design/EmptyStates.png: the dashboard before anything is recorded. */
export function DashboardEmptyPanel({
  month,
  onNavigate,
}: {
  month: string;
  onNavigate: (route: Route) => void;
}) {
  const id = useId();
  const can = useCan();
  return (
    <section className="card empty-main" aria-labelledby={`${id}-title`}>
      <span className="empty-icon" aria-hidden="true">
        ▦
      </span>
      <h2 id={`${id}-title`}>Your dashboard fills in as the month goes</h2>
      <p>
        {`You’re set up for ${month}. As paychecks land and bills and investment income are logged, this page shows whether you’re living within your means and how much of your bills investment income covers.`}
      </p>
      {can.write && (
        <div className="form-actions">
          <button type="button" className="button" onClick={() => onNavigate('paychecks')}>
            Mark your first paycheck
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => onNavigate('investment-income')}
          >
            Log investment income
          </button>
        </div>
      )}
    </section>
  );
}

export function DashboardPreview() {
  const nothing = formatMoney(0);
  return (
    <EmptyPreview
      tiles={[
        {
          label: 'Money in',
          value: nothing,
          note: 'Paychecks, other income + moved to checking',
        },
        { label: 'Money out', value: nothing, note: 'Bills and card payments' },
        { label: 'Kept', value: nothing, note: 'In minus out' },
        { label: 'Bills covered', value: '0%', note: 'By investment income moved to checking' },
      ]}
    />
  );
}

/** Spec §6.14: "Your first month", ticking off as each first action happens. */
export function FirstMonth({
  checklist,
  onOpen,
}: {
  checklist: FirstMonthChecklist;
  onOpen: (to: FirstMonthItem['to']) => void;
}) {
  const id = useId();
  return (
    <section className="first-month" aria-labelledby={`${id}-title`}>
      <div className="first-month-head">
        <h2 id={`${id}-title`}>Your first month</h2>
        <span>{checklist.doneText}</span>
      </div>
      <ul>
        {checklist.items.map((item) => (
          <li
            key={item.id}
            className={item.done ? 'first-month-done' : undefined}
            aria-label={`${item.title}, ${item.done ? 'done' : 'to do'}`}
          >
            <span className="first-month-box" aria-hidden="true">
              {item.done ? '✓' : ''}
            </span>
            <div>
              <strong>{item.title}</strong>
              <small>{item.detail}</small>
            </div>
            <button type="button" className="link-button" onClick={() => onOpen(item.to)}>
              {item.linkLabel}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** design/EmptyStates.png "A new year": nothing started yet, with last year one tap away. */
export function NewYear({
  year,
  onNavigate,
}: {
  year: number;
  onNavigate: (route: Route) => void;
}) {
  return (
    <section className="card" aria-label="A new year">
      <SectionState
        mark="1"
        title="A fresh year starts here"
        text="Your splits, recurring bills and paychecks carry over. Unmoved balances carry over too."
        action={{
          label: `View ${year - 1} in review →`,
          onClick: () => onNavigate('last-year-in-review'),
        }}
      />
    </section>
  );
}
