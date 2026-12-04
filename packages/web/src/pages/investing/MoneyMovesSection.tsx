import {
  addMonths,
  BUCKET_LABELS,
  BUCKETS,
  formatMoney,
  incomeMonth,
  monthName,
  moveWeekCards,
  weeksDoneText,
  type BucketAmounts,
} from '@withinmeans/domain';
import { useId, useState } from 'react';
import { useCan } from '../../permissions';
import type { TabProps } from './OptionsTab';
import { PricesPanel } from './PricesPanel';
import { WeekMovesCard } from './WeekMovesCard';

/** Spec §6.6: the month's money moves, from the carry-in to what goes into next month. */
export function MoneyMovesSection({
  data,
  client,
  changeable,
  reload,
  onNavigate,
}: TabProps & {
  /** The member may write; whether the month allows moves is worked out here. */
  changeable: boolean;
  onNavigate: (route: 'accounts' | 'allocation') => void;
}) {
  const id = useId();
  const can = useCan();
  const { moves } = incomeMonth(data);
  const cards = moveWeekCards(data);
  const [open, setOpen] = useState(() => cards.map((c) => c.startsOpen));
  const month = monthName(data.ym);
  const previous = monthName(addMonths(data.ym, -1));
  const next = monthName(addMonths(data.ym, 1));
  const writable = changeable && data.status !== 'closed';

  const link = (to: 'allocation', text: string) => (
    <a
      href={`/${to}`}
      onClick={(event) => {
        event.preventDefault();
        onNavigate(to);
      }}
    >
      {text}
    </a>
  );

  return (
    <section className="card moves" aria-labelledby={`${id}-title`}>
      <div className="card-head">
        <h2 id={`${id}-title`}>{`${month} money moves, week by week`}</h2>
        {moves && (
          <p className="moves-summary">
            <span>
              Moved so far <strong>{formatMoney(moves.movedCents)}</strong>
            </span>
            <span>{weeksDoneText(cards)}</span>
          </p>
        )}
      </div>
      <p className="help">
        {`Each week, new income is split by your settings and added to what’s left over. Enter what you actually moved. Anything you didn’t move carries into the next week, and into ${next}.`}
      </p>
      {moves === undefined ? (
        <p className="notice">
          <span>{`There are no splits for ${month}, so there is nothing to divide the income by.`}</span>
          {can.write && link('allocation', 'Set your splits')}
        </p>
      ) : (
        <>
          {data.status === 'not-started' && (
            <p className="notice">
              {can.write
                ? `This is a preview. Start ${month} to check off moves; what carries in is added then.`
                : `This is a preview: ${month} hasn’t been started.`}
            </p>
          )}
          {data.status === 'closed' && <p className="notice">{`${month} is closed.`}</p>}
          <Carry
            kind="in"
            title={`Carried in from ${previous}`}
            amounts={moves.carryIn}
            totalCents={moves.carryInCents}
          />
          <PricesPanel
            data={data}
            client={client}
            changeable={changeable}
            reload={reload}
            onAccounts={() => onNavigate('accounts')}
          />
          {cards.map((card, index) => (
            <WeekMovesCard
              key={card.week}
              ym={data.ym}
              card={card}
              holdings={data.holdings}
              client={client}
              changeable={writable && data.status === 'open'}
              reload={reload}
              open={open[index] ?? false}
              onToggle={() => setOpen((now) => now.map((o, i) => (i === index ? !o : o)))}
            />
          ))}
          <Carry
            kind="out"
            title={`Carries into ${next}`}
            amounts={moves.carryOut}
            totalCents={moves.carryOutCents}
          />
          {can.write && (
            <p className="moves-foot">{link('allocation', 'Change how income is split')}</p>
          )}
        </>
      )}
    </section>
  );
}

function Carry({
  kind,
  title,
  amounts,
  totalCents,
}: {
  kind: 'in' | 'out';
  title: string;
  amounts: BucketAmounts;
  totalCents: number;
}) {
  return (
    <section className={`carry-line carry-${kind}`} aria-label={title}>
      <strong>{`${title} · ${formatMoney(totalCents)}`}</strong>
      {BUCKETS.map((bucket) => (
        <span key={bucket}>
          <span className={`dot bucket-${bucket}`} aria-hidden="true" />
          {BUCKET_LABELS[bucket]} <strong>{formatMoney(amounts[bucket])}</strong>
        </span>
      ))}
    </section>
  );
}
