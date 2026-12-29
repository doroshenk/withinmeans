import {
  ADD_PRICES_TEXT,
  BUCKET_LABELS,
  BUCKETS,
  dollarText,
  formatMoney,
  isReinvestBucket,
  moveSuggestion,
  newThisWeekText,
  parseDollars,
  type Bucket,
  type BucketMove,
  type HoldingItem,
  type MoveWeekCard,
  type MoveWeekState,
} from '@withinmeans/domain';
import { useId, useRef } from 'react';
import type { IncomeClient, MoveKeyInput } from './types';
import { Messages } from './Messages';
import { useAct, type Act } from './useAct';

/** How each bucket is moved, on the desktop table and the phone screen. */
export const HOW: Record<Bucket, string> = {
  savings: 'Transfer to long-term savings',
  checking: 'Transfer to everyday checking',
  reinvest_weekly: 'Spread across your weekly & daily payers',
  reinvest_monthly: 'Spread across your monthly payers',
  reinvest_quarterly: 'Spread across your quarterly payers',
};

const STATE_LABEL: Record<MoveWeekState, string> = {
  nothing: 'Nothing to move',
  'to-do': 'To do',
  done: 'Done',
  upcoming: 'Upcoming',
};

export interface WeekMovesCardProps {
  ym: string;
  card: MoveWeekCard;
  holdings: HoldingItem[];
  client: IncomeClient;
  /** Moves can be checked off: a started, open month and a member who can write. */
  changeable: boolean;
  reload: () => Promise<void>;
  open: boolean;
  onToggle: () => void;
}

/** Spec §5.4 and §6.6: one week's moves, collapsible. */
export function WeekMovesCard({ card, open, onToggle, reload, ...rows }: WeekMovesCardProps) {
  const id = useId();
  const act = useAct(reload);
  const { totals } = card.moves;
  return (
    <section
      className={card.isCurrent ? 'move-week move-week-now' : 'move-week'}
      aria-label={`Week ${card.week}`}
    >
      <button
        type="button"
        className="move-week-head"
        aria-expanded={open}
        aria-controls={`${id}-body`}
        onClick={onToggle}
      >
        <span className="move-week-title">
          <span>
            <strong>{`Week ${card.week}`}</strong>
            {` · ${card.range}`}
            {card.isCurrent && <span className="bill-badge bill-badge-now">This week</span>}
          </span>
          <span className="help">{card.activity}</span>
        </span>
        <span className="move-week-figure">
          <span className="help">Income</span>
          <strong>{formatMoney(card.incomeCents)}</strong>
        </span>
        <span className="move-week-figure">
          <span className="help">Moved</span>
          <strong>{formatMoney(totals.movedCents)}</strong>
        </span>
        <span className="move-week-figure">
          <span className="help">Carries over</span>
          <strong className="carry">{formatMoney(totals.carryOutCents)}</strong>
        </span>
        <span className={`bill-badge move-state-${card.state}`}>{STATE_LABEL[card.state]}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div id={`${id}-body`} className="move-week-body">
          <p className="move-week-new">{newThisWeekText(card.shown)}</p>
          {card.isCurrent && card.state === 'nothing' && (
            <p className="week-clear">Nothing to move this week</p>
          )}
          <Messages problem={act.problem} notice={act.notice} />
          <table className="recurring-table moves-table">
            <thead>
              <tr>
                <th scope="col">Move to</th>
                <th scope="col">Carried in</th>
                <th scope="col">New this week</th>
                <th scope="col">Available</th>
                <th scope="col">You moved</th>
                <th scope="col">Carries over</th>
                <th scope="col">Suggestion</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {BUCKETS.map((bucket) => (
                <MoveRow
                  key={bucket}
                  bucket={bucket}
                  row={card.moves.buckets[bucket]}
                  week={card.week}
                  act={act}
                  {...rows}
                />
              ))}
              <tr className="moves-total">
                <th scope="row">Week total</th>
                <td className="amount" data-label="Carried in">
                  {formatMoney(totals.carryInCents)}
                </td>
                <td className="amount" data-label="New this week">
                  {formatMoney(totals.newCents)}
                </td>
                <td className="amount" data-label="Available">
                  {formatMoney(totals.availableCents)}
                </td>
                <td className="amount" data-label="You moved">
                  {formatMoney(totals.movedCents)}
                </td>
                <td className="amount carry" data-label="Carries over">
                  {formatMoney(totals.carryOutCents)}
                </td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

type MoveRowProps = Omit<WeekMovesCardProps, 'card' | 'open' | 'onToggle' | 'reload'> & {
  act: Act;
  week: MoveWeekCard['week'];
  bucket: Bucket;
  row: BucketMove;
};

function MoveRow({ ym, week, bucket, row, holdings, client, changeable, act }: MoveRowProps) {
  const label = BUCKET_LABELS[bucket];
  const where = `${label}, week ${week}`;
  const key: MoveKeyInput = { ym, week, bucket };
  const shown = dollarText(row.movedCents);
  const suggestion = moveSuggestion(bucket, row.availableCents, holdings);
  // Only what was typed is saved: a move not done shows 0.00, and typing 0.00 records $0 (F-03).
  const typed = useRef(false);

  const commit = (box: HTMLInputElement) => {
    if (!typed.current) return;
    // Reset before saving: a refused save puts the saved amount back, and leaving the box again
    // without typing doesn't retry it.
    typed.current = false;
    const movedCents = parseDollars(box.value);
    if (box.value.trim() === '' || movedCents === undefined || movedCents < 0) {
      if (box.value.trim() !== '') act.setProblem('Enter an amount, like 25.00.');
      box.value = shown;
      return;
    }
    if (row.done && movedCents === row.movedCents) return;
    void act
      .act(() => client.checkOffMove.mutate({ ...key, movedCents }))
      .then((saved) => {
        if (!saved) box.value = shown;
      });
  };

  const use = () =>
    void act.act(() =>
      isReinvestBucket(bucket)
        ? client.applyMoveSuggestion.mutate({ ym, week, bucket })
        : client.checkOffMove.mutate(key),
    );

  /** F-03: done at $0, so everything available carries over. */
  const carryOver = () => void act.act(() => client.checkOffMove.mutate({ ...key, movedCents: 0 }));

  return (
    <tr>
      <th scope="row">
        <span className={`dot bucket-${bucket}`} aria-hidden="true" />
        {label}
        <small className="help">{HOW[bucket]}</small>
      </th>
      <td className="amount" data-label="Carried in">
        {formatMoney(row.carryInCents)}
      </td>
      <td className="amount" data-label="New this week">
        {`+${formatMoney(row.newCents)}`}
      </td>
      <td className="amount" data-label="Available">
        {formatMoney(row.availableCents)}
      </td>
      <td className="amount" data-label="You moved">
        {changeable ? (
          <input
            // A new box when what is saved changes, so it shows what is saved.
            key={`${row.done}-${row.movedCents}`}
            type="text"
            inputMode="decimal"
            aria-label={`You moved: ${where}`}
            defaultValue={shown}
            onChange={() => (typed.current = true)}
            onBlur={(e) => commit(e.currentTarget)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        ) : (
          formatMoney(row.movedCents)
        )}
      </td>
      <td className="amount carry" data-label="Carries over">
        {formatMoney(row.carryOutCents)}
      </td>
      <td className="suggestion" data-label="Suggestion">
        <span
          className={!row.done && suggestion.text === ADD_PRICES_TEXT ? 'needs-info' : undefined}
        >
          {row.done ? 'Moved' : suggestion.text}
        </span>
        {changeable && !row.done && suggestion.canUse && (
          <button
            type="button"
            className="button button-quiet"
            aria-label={`Use: ${where}`}
            disabled={act.saving}
            onClick={use}
          >
            Use
          </button>
        )}
        {changeable && !row.done && row.availableCents > 0 && (
          <button
            type="button"
            className="button button-quiet"
            aria-label={`Carry over: ${where}`}
            disabled={act.saving}
            onClick={carryOver}
          >
            Carry over
          </button>
        )}
      </td>
      <td data-label="Done">
        {changeable ? (
          // The label makes the whole 44px square the checkbox's touch target.
          <label className="bill-check-target">
            <input
              type="checkbox"
              className="bill-check"
              aria-label={`Done: ${where}`}
              checked={row.done}
              disabled={act.saving || (!row.done && row.availableCents <= 0)}
              onChange={(e) => {
                // Read now: by the time the change runs, React has put the box back.
                const { checked } = e.target;
                void act.act(() =>
                  checked ? client.checkOffMove.mutate(key) : client.uncheckMove.mutate(key),
                );
              }}
            />
          </label>
        ) : (
          <span>{row.done ? 'Done' : 'Not done'}</span>
        )}
      </td>
    </tr>
  );
}
