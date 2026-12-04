import {
  formatMoney,
  formatMonthDay,
  incomeMonth,
  paidThisMonthText,
  tickerPayments,
  type DividendIncomeType,
  type TickerPayments,
} from '@withinmeans/domain';
import { HoldingForm } from '../accounts/HoldingForm';
import { ConfirmDelete } from './ConfirmDelete';
import { Messages } from './Messages';
import type { TabProps } from './OptionsTab';
import { PaymentForm } from './PaymentForm';
import type { NewDividendInput } from './types';
import { useAct } from './useAct';
import { WeekGrid } from './WeekGrid';

const TITLE: Record<DividendIncomeType, string> = {
  weekly: 'Weekly & daily dividends',
  monthly: 'Monthly dividends',
};

/** Spec §6.6, the two dividend tabs. */
export function DividendTab({
  type,
  data,
  client,
  changeable,
  reload,
  focusSignal,
}: TabProps & {
  type: DividendIncomeType;
  /** Counts the presses of "+ Log income". */
  focusSignal: number;
}) {
  const { act, saving, problem, setProblem, notice } = useAct(reload);
  const adding = useAct(reload);
  const tickers = tickerPayments(data, type);
  const payers = tickers.filter((t) => t.holding !== undefined).map((t) => t.ticker);

  const logPayment = (input: NewDividendInput) =>
    act(
      () => client.logDividend.mutate(input),
      `Logged ${formatMoney(input.amountCents)} from ${input.ticker}.`,
    );

  return (
    <>
      <div className="card-head">
        <h2>{TITLE[type]}</h2>
        {type === 'monthly' && <p className="help">{paidThisMonthText(tickers)}</p>}
      </div>
      <Messages problem={problem} notice={notice} />
      {changeable && payers.length > 0 && (
        <PaymentForm
          data={data}
          tickers={payers}
          saving={saving}
          focusSignal={focusSignal}
          onProblem={setProblem}
          onSave={logPayment}
        />
      )}
      {tickers.length === 0 && <p className="help">No tickers that pay this way yet.</p>}
      <div className="payer-list">
        {tickers.map((t) => (
          <section key={t.ticker} className="payer" aria-label={t.ticker}>
            <div className="payer-head">
              <h3>{t.ticker}</h3>
              <strong>{formatMoney(t.totalCents)}</strong>
            </div>
            {changeable && t.holding?.payFrequency === 'daily' && (
              <WeekGrid
                data={data}
                ticker={t.ticker}
                saving={saving}
                onProblem={setProblem}
                onSave={(input) =>
                  void act(() => client.saveDividendWeek.mutate(input), `Saved ${t.ticker}’s week.`)
                }
              />
            )}
            <Payments
              paid={t}
              changeable={changeable}
              saving={saving}
              onDelete={(id) =>
                void act(() => client.removeDividend.mutate({ id }), 'Deleted the payment.')
              }
            />
          </section>
        ))}
      </div>
      <p className="tab-total">
        <span>{`${TITLE[type]} total`}</span>
        <strong>{formatMoney(incomeMonth(data).income.totals[type])}</strong>
      </p>
      {changeable && (
        <div className="add-ticker">
          <h3>Add a new ticker</h3>
          <HoldingForm
            saving={adding.saving}
            problem={adding.problem}
            onProblem={adding.setProblem}
            onSave={(input) => adding.act(() => client.addHolding.mutate(input))}
          />
        </div>
      )}
    </>
  );
}

function Payments({
  paid,
  changeable,
  saving,
  onDelete,
}: {
  paid: TickerPayments;
  changeable: boolean;
  saving: boolean;
  onDelete: (id: string) => void;
}) {
  if (paid.payments.length === 0) return <p className="help">Nothing paid this month</p>;
  return (
    <ul className="payment-list">
      {paid.payments.map((p) => {
        const day = formatMonthDay(p.date);
        return (
          <li key={p.id}>
            <span>{day}</span>
            <strong>{formatMoney(p.amountCents)}</strong>
            {changeable && (
              <ConfirmDelete
                label={`Delete ${p.ticker} payment, ${day}`}
                question={`Delete the ${day} payment?`}
                disabled={saving}
                onDelete={() => onDelete(p.id)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
