import {
  dollarText,
  formatMoney,
  formatMonthDay,
  moneyInNowText,
  parseDollars,
  receivedDateChoices,
  receivedDifferenceText,
  receivedDraftError,
  receivedHintText,
} from '@withinmeans/domain';
import { useId, useState } from 'react';
import { useModal } from '../../shell/useModal';
import type { Received } from './PaycheckList';
import type { PageRow } from './types';

export interface LandedSheetProps {
  pay: PageRow;
  today: string;
  ym: string;
  /** The month's money in as it stands (§5.6). */
  moneyInCents: number;
  /** The schedule's most recently received amount. */
  lastCents: number | null;
  saving: boolean;
  problem: string | null;
  onProblem: (problem: string | null) => void;
  onSave: (value: Omit<Received, 'id'>) => void;
  onUndo: () => void;
  onClose: () => void;
}

/** Spec §6.15: the phone's "It landed" sheet: mark a paycheck received, then see what changed. */
export function LandedSheet(props: LandedSheetProps) {
  const { pay, saving, problem, onClose } = props;
  const id = useId();
  // The sheet stays until a save answers, so that a failure is never missed.
  const close = () => {
    if (!saving) onClose();
  };
  const dialog = useModal(close, 'input');
  return (
    <div className="sheet-backdrop">
      <div
        ref={dialog}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
      >
        <div className="sheet-head">
          <h2 id={`${id}-title`}>{`${pay.scheduleName} · ${formatMonthDay(pay.expectedDate)}`}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            disabled={saving}
            onClick={close}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        {problem !== null && (
          <p role="alert" className="error">
            {problem}
          </p>
        )}
        {pay.receivedCents === null ? (
          <LandedForm {...props} />
        ) : (
          <Landed {...props} receivedCents={pay.receivedCents} />
        )}
      </div>
    </div>
  );
}

function LandedForm({ pay, today, lastCents, saving, onProblem, onSave }: LandedSheetProps) {
  const id = useId();
  const { choices, selected } = receivedDateChoices(pay.expectedDate, today);
  const [amount, setAmount] = useState(dollarText(pay.expectedCents));
  const [date, setDate] = useState(selected);
  const [other, setOther] = useState(false);

  const submit = () => {
    const error = receivedDraftError({ amountText: amount, date });
    onProblem(error ?? null);
    if (error !== undefined) return;
    onSave({ receivedCents: parseDollars(amount) ?? 0, receivedDate: date });
  };

  return (
    <form
      className="sheet-body"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={`${id}-amount`}>Amount that landed</label>
      <div className="sheet-amount">
        <span aria-hidden="true">$</span>
        <input
          id={`${id}-amount`}
          type="text"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <p className="help">{receivedHintText(pay.expectedCents, lastCents)}</p>
      <div className="sheet-dates" role="group" aria-label="When it landed">
        {choices.map((choice) => (
          <button
            key={choice.date}
            type="button"
            aria-pressed={!other && choice.date === date}
            onClick={() => {
              setOther(false);
              setDate(choice.date);
            }}
          >
            {choice.label}
          </button>
        ))}
      </div>
      {other ? (
        <div className="field">
          <label htmlFor={`${id}-date`}>Date received</label>
          <input
            id={`${id}-date`}
            type="date"
            autoFocus
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      ) : (
        <button type="button" className="link" onClick={() => setOther(true)}>
          Another date
        </button>
      )}
      {pay.accountName !== null && (
        <p>
          Into <strong>{pay.accountName}</strong>
        </p>
      )}
      <button type="submit" className="button" disabled={saving}>
        Mark received
      </button>
    </form>
  );
}

function Landed({
  pay,
  ym,
  moneyInCents,
  receivedCents,
  saving,
  onUndo,
  onClose,
}: LandedSheetProps & { receivedCents: number }) {
  return (
    <div className="sheet-body">
      <div role="status" className="sheet-done">
        <p className="sheet-done-amount">{`✓ Received ${formatMoney(receivedCents)}`}</p>
        <p>{receivedDifferenceText(receivedCents, pay.expectedCents)}</p>
        <p>
          <strong>{moneyInNowText(ym, moneyInCents)}</strong>
        </p>
      </div>
      <button type="button" className="button" autoFocus disabled={saving} onClick={onClose}>
        Done
      </button>
      <button type="button" className="button button-quiet" disabled={saving} onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
