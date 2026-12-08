import {
  monthLabel,
  monthName,
  startPreview,
  wrapUpInput,
  type StartMonthData,
  type WrapUpChoices,
} from '@withinmeans/domain';
import { useEffect, useId, useState } from 'react';
import { apiErrorMessage, GENERIC_ERROR } from '../auth/errors';
import { useCan } from '../permissions';
import { useNoteMovesChanged } from '../shell/movesCard';
import type { Route } from '../shell/Shell';
import { CarryOver, MonthPreview } from './startMonth/Review';
import type { StartMonthClient } from './startMonth/types';
import { WrapUp } from './startMonth/WrapUp';

export interface StartMonthPageProps {
  client: StartMonthClient;
  /** Choices made on an earlier visit, so following a link doesn't lose them. */
  initialChoices?: WrapUpChoices;
  onChoices?: (choices: WrapUpChoices) => void;
  /** With a month, the page opens on it. */
  onNavigate?: (route: Route, ym?: string) => void;
}

type Load =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; start: StartMonthData | null };

/** Spec §5.11, §6.8: wrap up, what carries over, preview and start. Nothing is saved until Start. */
export function StartMonthPage({
  client,
  initialChoices = {},
  onChoices = () => {},
  onNavigate = () => {},
}: StartMonthPageProps) {
  const can = useCan();
  const noteMovesChanged = useNoteMovesChanged();
  const id = useId();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [step, setStep] = useState(0);
  const [choices, setChoices] = useState<WrapUpChoices>(initialChoices);
  const choose = (next: WrapUpChoices) => {
    setChoices(next);
    onChoices(next);
  };
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    client.startMonthPage.query().then(
      ({ start }) => !cancelled && setLoad({ kind: 'ready', start }),
      () => !cancelled && setLoad({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  if (load.kind !== 'ready' || load.start === null) {
    return (
      <main className="page">
        {load.kind === 'loading' && <p role="status">Loading…</p>}
        {load.kind === 'error' && <p role="alert">{GENERIC_ERROR}</p>}
        {load.kind === 'ready' && (
          <section className="card empty-main">
            <h1>Nothing to start yet</h1>
            <p>The next month can be started from the Monday it begins.</p>
            <div className="form-actions">
              <button type="button" className="button" onClick={() => onNavigate('bills')}>
                Go to Bills
              </button>
            </div>
          </section>
        )}
      </main>
    );
  }

  const data = load.start;
  const from = monthName(data.from);
  const to = monthName(data.to);
  const preview = startPreview(data, choices);
  const steps = [`Wrap up ${from}`, 'What carries over', `${to} preview`, `Start ${to}`];
  const forward = ['Review carry-overs', `Preview ${to}`, 'Review and start'];

  const submit = async () => {
    setSaving(true);
    setProblem(null);
    try {
      await client.startMonth.mutate(wrapUpInput(data, choices));
      setStarted(true);
      onChoices({});
      noteMovesChanged();
    } catch (error) {
      setProblem(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <p className="page-kicker">New month</p>
          <h1>{`Start ${monthLabel(data.to)}`}</h1>
          <p>{`Tie up ${from}, see what carries over, and check what ${to} will be set up with.`}</p>
        </div>
      </header>
      {!can.write ? (
        <p className="help">Only members who can make changes can start a month.</p>
      ) : started ? (
        <section className="card">
          <p role="status">{`${to} has started. ${from} is closed.`}</p>
          <button type="button" className="button" onClick={() => onNavigate('bills', data.to)}>
            {`Go to ${to}’s bills`}
          </button>
        </section>
      ) : (
        <>
          <ol className="start-steps" aria-label="Steps">
            {steps.map((title, i) => (
              <li key={title}>
                <button
                  type="button"
                  aria-current={i === step ? 'step' : undefined}
                  onClick={() => setStep(i)}
                >
                  <span className="start-number" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>
                    <small>{`Step ${i + 1}`}</small>
                    <strong>{title}</strong>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {/* Kept on the other steps, so an open paycheck form is not lost. */}
          <div hidden={step !== 0}>
            <WrapUp data={data} choices={choices} onChoices={choose} onNavigate={onNavigate} />
          </div>
          {step === 1 && <CarryOver data={data} />}
          {step === 2 && (
            <MonthPreview data={data} preview={preview} onSplits={() => onNavigate('allocation')} />
          )}
          {step === 3 && (
            <section className="card" aria-labelledby={`${id}-title`}>
              <h2 id={`${id}-title`}>{`Ready for ${to}`}</h2>
              <p>
                {`${from} will close and be locked. ${to} opens with its bills, paychecks and what carries over. Anything left unmarked moves to ${to}.`}
              </p>
              {problem !== null && (
                <p role="alert" className="error">
                  {problem}
                </p>
              )}
              <button
                type="button"
                className="button"
                disabled={saving}
                onClick={() => void submit()}
              >
                {`Start ${to}`}
              </button>
            </section>
          )}
          {step < 3 && (
            <div className="start-footer">
              {step > 0 && (
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => setStep(step - 1)}
                >
                  Back
                </button>
              )}
              <button type="button" className="button" onClick={() => setStep(step + 1)}>
                {forward[step]}
                <span aria-hidden="true"> →</span>
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
