import {
  buyBackPreviewText,
  dollarText,
  optionActionError,
  optionTermsError,
  parseDollars,
  type OptionTradeItem,
} from '@withinmeans/domain';
import { useState } from 'react';
import { contractCount, positiveCents } from './amounts';
import { Field } from './Field';
import type { RollTradeInput } from './types';

type Action = 'expired' | 'closed' | 'rolled' | 'assigned';

const ACTIONS: Record<Action, { label: string; help: string; save: string }> = {
  expired: {
    label: 'Expired worthless',
    help: 'Nothing to pay: you keep the whole premium.',
    save: 'Save as expired',
  },
  closed: {
    label: 'Bought to close',
    help: 'You bought it back before expiration. Enter the total you paid for all contracts.',
    save: 'Save close',
  },
  rolled: {
    label: 'Rolled',
    help: 'You bought it back and opened a new trade the same day.',
    save: 'Save roll',
  },
  assigned: {
    label: 'Assigned',
    help: 'Your holdings stay as they are. Record the share trade on Accounts.',
    save: 'Save assignment',
  },
};

const ORDER: readonly Action[] = ['expired', 'closed', 'rolled', 'assigned'];

export type TradeChange =
  | { action: 'expired' }
  | { action: 'closed'; date: string; costCents: number }
  | { action: 'rolled'; roll: Omit<RollTradeInput, 'id'> }
  | { action: 'assigned'; date: string };

/** Spec §6.6: the action panel of an open trade. */
export function TradeActions({
  trade,
  today,
  saving,
  onProblem,
  onSave,
  onCancel,
}: {
  trade: OptionTradeItem;
  today: string;
  saving: boolean;
  onProblem: (problem: string | null) => void;
  onSave: (change: TradeChange) => void;
  onCancel: () => void;
}) {
  const [action, setAction] = useState<Action>('closed');
  const [date, setDate] = useState(today);
  const [cost, setCost] = useState('');
  const [strike, setStrike] = useState(() => dollarText(trade.strikeCents));
  const [expiration, setExpiration] = useState('');
  const [contracts, setContracts] = useState(() => String(trade.contracts));
  const [premium, setPremium] = useState('');
  const costCents = parseDollars(cost);
  const buyingBack = action === 'closed' || action === 'rolled';
  const tooSoon =
    action === 'expired' ? optionActionError(trade, { action: 'expired', today }) : undefined;

  /** The change the panel describes, or what is wrong with it. */
  const draft = (): TradeChange | string => {
    if (action === 'expired') return { action };
    const dateProblem = date === '' ? 'Pick a date.' : optionActionError(trade, { action, date });
    if (dateProblem !== undefined) return dateProblem;
    if (action === 'assigned') return { action, date };
    if (costCents === undefined || costCents < 0) return 'Enter what you paid to buy it back.';
    if (action === 'closed') return { action, date, costCents };
    const strikeCents = positiveCents(strike);
    const premiumCents = positiveCents(premium);
    const count = contractCount(contracts);
    if (strikeCents === undefined) return 'Enter the new strike price.';
    if (expiration === '') return 'Pick the new expiration date.';
    if (count === undefined) return 'Enter a whole number of contracts.';
    if (premiumCents === undefined) return 'Enter the new premium.';
    const terms = optionTermsError({ openDate: date, expiration });
    if (terms !== undefined) return terms;
    return {
      action,
      roll: { date, costCents, strikeCents, expiration, contracts: count, premiumCents },
    };
  };

  const submit = () => {
    const change = draft();
    onProblem(typeof change === 'string' ? change : null);
    if (typeof change !== 'string') onSave(change);
  };

  return (
    <div className="trade-panel">
      <div className="segmented" role="group" aria-label="What happened">
        {ORDER.map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={a === action}
            onClick={() => {
              setAction(a);
              onProblem(null);
            }}
          >
            {ACTIONS[a].label}
          </button>
        ))}
      </div>
      <p className="help">{tooSoon ?? ACTIONS[action].help}</p>
      <div className="income-fields">
        {action !== 'expired' && <Field label="Date" type="date" value={date} onValue={setDate} />}
        {buyingBack && (
          <Field
            label="Total paid to buy back"
            inputMode="decimal"
            value={cost}
            onValue={setCost}
          />
        )}
        {action === 'rolled' && (
          <>
            <Field label="New strike" inputMode="decimal" value={strike} onValue={setStrike} />
            <Field label="New expiration" type="date" value={expiration} onValue={setExpiration} />
            <Field label="Contracts" inputMode="numeric" value={contracts} onValue={setContracts} />
            <Field label="New premium" inputMode="decimal" value={premium} onValue={setPremium} />
          </>
        )}
      </div>
      {buyingBack && date !== '' && costCents !== undefined && costCents >= 0 && (
        <p className="trade-preview">
          {buyBackPreviewText({ premiumCents: trade.premiumCents, costCents, date, today })}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="button button-quiet" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button"
          disabled={saving || tooSoon !== undefined}
          onClick={submit}
        >
          {ACTIONS[action].save}
        </button>
      </div>
    </div>
  );
}
