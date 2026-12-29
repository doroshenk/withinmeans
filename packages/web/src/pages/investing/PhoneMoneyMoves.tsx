import {
  ADD_PRICES_TEXT,
  BUCKET_LABELS,
  BUCKETS,
  defaultMoveCents,
  dollarText,
  formatMoney,
  isReinvestBucket,
  moveSuggestion,
  moveWeekCards,
  parseDollars,
  type Bucket,
  type BucketMove,
  type HoldingItem,
  type MovesCard,
} from '@withinmeans/domain';
import { useEffect, useId, useRef, useState } from 'react';
import { Messages } from './Messages';
import type { TabProps } from './OptionsTab';
import type { IncomeClient, MoveKeyInput } from './types';
import { useAct, type Act } from './useAct';
import { HOW } from './WeekMovesCard';

/** This week's moves, when there are some to show. */
export type ReadyMoves = Extract<MovesCard, { kind: 'ready' }>;

/** Spec §6.15 (4), design/Phone.png: the phone's "Money moves", for the week it is now. */
export function PhoneMoneyMoves({
  data,
  client,
  changeable,
  reload,
  week,
  onClose,
}: TabProps & { week: ReadyMoves; onClose: () => void }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const card = moveWeekCards(data).find((c) => c.week === week.week);
  if (card === undefined) return null;

  return (
    <main className="page phone-moves">
      <header className="log-head">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            Money moves
          </h1>
          <p className="help">{`Week ${week.week} · ${week.range}`}</p>
        </div>
        <button type="button" className="log-close" aria-label="Close" onClick={onClose}>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <section className="moves-left" aria-labelledby={`${id}-left`}>
        <p className="moves-left-line">
          <span id={`${id}-left`}>Left to move this week</span>
          <strong>{formatMoney(week.readyCents)}</strong>
        </p>
        <span className="moves-progress" aria-hidden="true">
          {BUCKETS.map((bucket, n) => (
            <span key={bucket} className={n < week.doneCount ? 'done' : undefined} />
          ))}
        </span>
        <p className="help">
          {`${week.doneCount} of ${BUCKETS.length} done · ${formatMoney(card.moves.totals.movedCents)} moved`}
        </p>
      </section>
      <ul className="move-cards">
        {BUCKETS.map((bucket) => (
          <MoveCard
            key={bucket}
            at={{ ym: data.ym, week: week.week, bucket }}
            row={card.moves.buckets[bucket]}
            holdings={data.holdings}
            client={client}
            changeable={changeable}
            reload={reload}
          />
        ))}
      </ul>
    </main>
  );
}

function MoveCard({
  at,
  row,
  holdings,
  client,
  changeable,
  reload,
}: {
  at: MoveKeyInput;
  row: BucketMove;
  holdings: HoldingItem[];
  client: IncomeClient;
  changeable: boolean;
  reload: () => Promise<void>;
}) {
  // Each card has its own, so what goes wrong is said where the thumb is.
  const act = useAct(reload);
  const { bucket } = at;
  const label = BUCKET_LABELS[bucket];
  const where = `${label}, week ${at.week}`;
  const something = row.done || row.availableCents > 0;
  const suggestion = moveSuggestion(bucket, row.availableCents, holdings);

  // The same calls as the desktop's table: its checkbox, its "Use" and its "You moved" box.
  const tick = (checked: boolean) =>
    void act.act(() => (checked ? client.checkOffMove.mutate(at) : client.uncheckMove.mutate(at)));

  return (
    <li className={row.done ? 'move-card move-card-done' : 'move-card'} aria-label={label}>
      {changeable ? (
        <label className="bill-check-target">
          <input
            type="checkbox"
            className="bill-check"
            aria-label={`Done: ${where}`}
            checked={row.done}
            disabled={act.saving || !something}
            onChange={(e) => tick(e.target.checked)}
          />
        </label>
      ) : (
        <span className="move-card-state">{row.done ? 'Done' : 'Not done'}</span>
      )}
      <div className="move-card-body">
        <p className="move-card-line">
          <strong>
            <span className={`dot bucket-${bucket}`} aria-hidden="true" />
            {label}
          </strong>
          <strong>
            {formatMoney(row.done ? row.movedCents : defaultMoveCents(row.availableCents))}
          </strong>
        </p>
        <p className="help">
          {row.carryInCents > 0
            ? `${HOW[bucket]} · includes ${formatMoney(row.carryInCents)} carried in`
            : HOW[bucket]}
        </p>
        {row.done && row.carryOutCents > 0 && (
          <p className="help">{`${formatMoney(row.carryOutCents)} carries over`}</p>
        )}
        {!something && <p className="help">Nothing to move</p>}
        {!row.done && something && isReinvestBucket(bucket) && (
          <p className="move-card-suggestion">
            <span className={suggestion.text === ADD_PRICES_TEXT ? 'needs-info' : undefined}>
              {`Suggested: ${suggestion.text}`}
            </span>
            {changeable && suggestion.canUse && (
              <button
                type="button"
                className="button button-quiet"
                aria-label={`Use: ${where}`}
                disabled={act.saving}
                onClick={() =>
                  void act.act(() =>
                    client.applyMoveSuggestion.mutate({ ym: at.ym, week: at.week, bucket }),
                  )
                }
              >
                Use
              </button>
            )}
          </p>
        )}
        {changeable && !row.done && row.availableCents > 0 && (
          <button
            type="button"
            className="link-button"
            aria-label={`Carry over: ${where}`}
            disabled={act.saving}
            onClick={() => void act.act(() => client.checkOffMove.mutate({ ...at, movedCents: 0 }))}
          >
            Carry over
          </button>
        )}
        {changeable && something && <DifferentAmount at={at} row={row} client={client} act={act} />}
        <Messages problem={act.problem} notice={act.notice} />
      </div>
    </li>
  );
}

/** "Moved a different amount": less than available, and the rest carries over. */
function DifferentAmount({
  at,
  row,
  client,
  act,
}: {
  at: MoveKeyInput & { bucket: Bucket };
  row: BucketMove;
  client: IncomeClient;
  act: Act;
}) {
  const id = useId();
  /** Null while the box is closed. */
  const [text, setText] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const label = BUCKET_LABELS[at.bucket];
  const open = text !== null;

  // Focus follows: into the box, and back to the link that opened it.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    (open ? box : opener).current?.focus();
  }, [open]);

  const close = () => {
    act.setProblem(null);
    setText(null);
  };

  const save = async () => {
    const movedCents = parseDollars(text ?? '');
    if (movedCents === undefined || movedCents < 0) {
      return act.setProblem('Enter an amount, like 25.00.');
    }
    if (row.done && movedCents === row.movedCents) return close();
    if (await act.act(() => client.checkOffMove.mutate({ ...at, movedCents }))) setText(null);
  };

  if (text === null) {
    return (
      <button
        ref={opener}
        type="button"
        className="link-button"
        aria-label={`Moved a different amount: ${label}`}
        onClick={() =>
          setText(dollarText(row.done ? row.movedCents : defaultMoveCents(row.availableCents)))
        }
      >
        Moved a different amount
      </button>
    );
  }
  return (
    <form
      className="move-card-amount"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label htmlFor={id}>{`Amount moved: ${label}`}</label>
      <input
        ref={box}
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="button" className="button button-quiet" onClick={close}>
        Cancel
      </button>
      <button type="submit" className="button" disabled={act.saving}>
        Save
      </button>
    </form>
  );
}
