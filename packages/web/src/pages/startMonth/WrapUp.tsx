import {
  formatMoney,
  formatMonthDay,
  formatShortDate,
  monthName,
  parseYm,
  wrapUpProgress,
  type StartMonthData,
  type WrapUpChoices,
} from '@withinmeans/domain';
import { useId, useState } from 'react';
import { ReceivedForm } from '../paychecks/ReceivedForm';
import type { Route } from '../../shell/Shell';
import { FormSheet } from '../../shell/FormSheet';

type Choice = WrapUpChoices[string];

export interface WrapUpProps {
  data: StartMonthData;
  choices: WrapUpChoices;
  onChoices: (choices: WrapUpChoices) => void;
  onNavigate: (route: Route, ym?: string) => void;
}

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Weeks 3 and 4". */
function weeksText(weeks: readonly number[]): string {
  if (weeks.length === 1) return `Week ${weeks[0]}`;
  return `Weeks ${weeks.slice(0, -1).join(', ')} and ${weeks.at(-1)}`;
}

function Choices({
  label,
  chosen,
  options,
  onPick,
}: {
  label: string;
  chosen: Choice['choice'] | undefined;
  options: [Choice['choice'], string][];
  onPick: (choice: Choice['choice']) => void;
}) {
  return (
    <div className="segmented start-choices" role="group" aria-label={label}>
      {options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          data-choice={value}
          aria-pressed={chosen === value}
          onClick={() => onPick(value)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Spec §5.11 step 1: each unpaid bill and unmarked paycheck, and what else is still open. */
export function WrapUp({ data, choices, onChoices, onNavigate }: WrapUpProps) {
  const id = useId();
  const [receiving, setReceiving] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const from = monthName(data.from);
  const to = monthName(data.to);
  const move = `Move to ${SHORT[parseYm(data.to).month - 1]}`;
  const items = [...data.bills, ...data.paychecks].map((item) => item.id);
  const progress = wrapUpProgress(items, new Set(Object.keys(choices)));

  const rowClass = (itemId: string) =>
    itemId in choices ? 'start-row' : 'start-row start-row-open';

  /** Picking what is already picked takes it back. */
  const pick = (itemId: string, choice: Choice) => {
    const { [itemId]: before, ...others } = choices;
    const again = before?.choice === choice.choice && choice.choice !== 'received';
    onChoices(again ? others : { ...others, [itemId]: choice });
  };

  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <div className="card-head">
        <div>
          <h2 id={`${id}-title`}>{`Wrap up ${from}`}</h2>
          <p className="help">{`Loose ends we found. Anything you leave alone moves to ${to}.`}</p>
        </div>
        <p className="start-handled">{`${progress.handled} of ${progress.total} handled`}</p>
      </div>
      <div className="start-progress" aria-hidden="true">
        <span style={{ width: `${progress.pct}%` }} />
      </div>

      {items.length === 0 && <p className="notice">{`Every bill and paycheck is marked.`}</p>}

      {data.bills.length > 0 && (
        <>
          <div className="card-head">
            <h3>Bills not marked paid</h3>
            <button
              type="button"
              className="button button-quiet"
              onClick={() =>
                onChoices({
                  ...choices,
                  ...Object.fromEntries(data.bills.map((b) => [b.id, { choice: 'paid' }])),
                })
              }
            >
              Mark all paid
            </button>
          </div>
          <ul className="start-rows">
            {data.bills.map((bill) => (
              <li key={bill.id} className={rowClass(bill.id)}>
                <div>
                  <strong>{bill.name}</strong>
                  <span className="help">
                    {`Due ${formatMonthDay(bill.dueDate)} · ${bill.kind === 'recurring' ? 'Recurring' : 'One-time'}`}
                  </span>
                </div>
                <strong className="start-amount">{formatMoney(bill.amountCents)}</strong>
                <Choices
                  label={bill.name}
                  chosen={choices[bill.id]?.choice}
                  options={[
                    ['paid', 'Paid'],
                    ['move', move],
                    ['drop', 'Didn’t happen'],
                  ]}
                  onPick={(choice) => choice !== 'received' && pick(bill.id, { choice })}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      {data.paychecks.length > 0 && (
        <>
          <h3>Paychecks not marked received</h3>
          <ul className="start-rows">
            {data.paychecks.map((pay) => {
              const made = choices[pay.id];
              return (
                <li key={pay.id} className={rowClass(pay.id)}>
                  <div>
                    <strong>{pay.scheduleName}</strong>
                    <span className="help">
                      {made?.choice === 'received'
                        ? `Received ${formatMoney(made.receivedCents)} on ${formatShortDate(made.receivedDate)}`
                        : `Expected ${formatShortDate(pay.expectedDate)}`}
                    </span>
                  </div>
                  <strong className="start-amount">{formatMoney(pay.expectedCents)}</strong>
                  <Choices
                    label={`${pay.scheduleName}, ${formatShortDate(pay.expectedDate)}`}
                    chosen={made?.choice}
                    options={[
                      ['received', 'Received'],
                      ['move', move],
                      ['drop', 'Didn’t happen'],
                    ]}
                    onPick={(choice) => {
                      setProblem(null);
                      // Received asks for the amount first.
                      setReceiving(choice === 'received' ? pay.id : null);
                      if (choice === 'move' || choice === 'drop') pick(pay.id, { choice });
                    }}
                  />
                  {receiving === pay.id && (
                    <div className="start-received">
                      <FormSheet
                        title="Mark received"
                        problem={problem}
                        onClose={() => setReceiving(null)}
                      >
                        <ReceivedForm
                          pay={pay}
                          saving={false}
                          onProblem={setProblem}
                          onCancel={() => setReceiving(null)}
                          onSave={(value) => {
                            pick(pay.id, { choice: 'received', ...value });
                            setReceiving(null);
                            return Promise.resolve();
                          }}
                        />
                      </FormSheet>
                      {problem !== null && (
                        <p role="alert" className="error">
                          {problem}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {(data.cardsMissing.length > 0 || data.weeksNotMoved.length > 0) && (
        <div className="start-notes">
          {data.cardsMissing.length > 0 && (
            <div className="start-note">
              <p className="help">{`Card with no ${from} balance`}</p>
              <strong>{data.cardsMissing.join(', ')}</strong>
              <p className="help">
                If there was no statement, skip it. Otherwise enter it on the Bills page.
              </p>
              <button
                type="button"
                className="link-button"
                onClick={() => onNavigate('bills', data.from)}
              >
                Enter balance
              </button>
            </div>
          )}
          {data.weeksNotMoved.length > 0 && (
            <div className="start-note">
              <p className="help">Money moves not entered</p>
              <strong>{weeksText(data.weeksNotMoved)}</strong>
              <p className="help">
                {`If you skip them, ${formatMoney(data.carryOutCents)} carries into ${to}’s first week.`}
              </p>
              <button
                type="button"
                className="link-button"
                onClick={() => onNavigate('investment-income', data.from)}
              >
                Enter money moves
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
