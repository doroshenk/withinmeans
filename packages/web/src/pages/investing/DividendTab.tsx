import {
  formatMoney,
  formatMonthDay,
  incomeMonth,
  paidThisMonthText,
  payingTickers,
  tickerPayments,
  type DividendIncomeType,
  type TickerPayments,
} from '@withinmeans/domain';
import { useEffect, useRef, useState } from 'react';
import { HoldingForm } from '../accounts/HoldingForm';
import { ConfirmDelete } from './ConfirmDelete';
import { Messages } from './Messages';
import type { TabProps } from './OptionsTab';
import { PaymentForm } from './PaymentForm';
import type { NewDividendInput } from './types';
import { useAct } from './useAct';
import { WeekGrid } from './WeekGrid';
import { closing, FormOnDemand } from '../../shell/FormSheet';
import { PHONE_QUERY, useMediaQuery } from '../../shell/useMediaQuery';

const TITLE: Record<DividendIncomeType, string> = {
  weekly: 'Weekly & daily dividends',
  monthly: 'Monthly dividends',
  quarterly: 'Quarterly dividends',
};

/** Spec §6.6, the dividend tabs: weekly & daily, monthly and quarterly. */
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
  const [addSheet, setAddSheet] = useState(false);
  const phone = useMediaQuery(PHONE_QUERY);
  const tickers = tickerPayments(data, type);
  const payers = payingTickers(data, type);
  const addTicker = useRef<HTMLDivElement>(null);
  // With no ticker to pay, "+ Log income" starts with adding one.
  const nobodyPays = payers.length === 0;
  useEffect(() => {
    if (focusSignal > 0 && nobodyPays) addTicker.current?.querySelector('input')?.focus();
  }, [focusSignal, nobodyPays]);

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
        <FormOnDemand
          label="+ Log a payment"
          title="Log a payment"
          onClose={() => setProblem(null)}
          saving={saving}
          problem={problem}
        >
          {(done) => (
            <PaymentForm
              data={data}
              tickers={payers}
              saving={saving}
              focusSignal={focusSignal}
              onProblem={setProblem}
              onSave={closing(logPayment, done)}
            />
          )}
        </FormOnDemand>
      )}
      {tickers.length === 0 && <p className="help">No tickers that pay this way yet.</p>}
      <div className="payer-list">
        {tickers.map((t) => (
          <section key={t.ticker} className="payer" aria-label={t.ticker}>
            <div className="payer-head">
              <h3>{t.ticker}</h3>
              <strong>{formatMoney(t.totalCents)}</strong>
            </div>
            {changeable && payers.includes(t.ticker) && t.holding?.payFrequency === 'daily' && (
              <FormOnDemand
                label={`+ Edit ${t.ticker}’s week`}
                title={`${t.ticker}’s week`}
                onClose={() => setProblem(null)}
                saving={saving}
                problem={problem}
              >
                {(done) => (
                  <WeekGrid
                    data={data}
                    ticker={t.ticker}
                    saving={saving}
                    onProblem={setProblem}
                    onSave={(input) =>
                      void act(
                        () => client.saveDividendWeek.mutate(input),
                        `Saved ${t.ticker}’s week.`,
                      ).then((saved) => saved && done())
                    }
                  />
                )}
              </FormOnDemand>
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
        <div ref={addTicker} className="add-ticker">
          <h3>Add a new ticker</h3>
          <FormOnDemand
            label="+ Add a new ticker"
            title="Add a new ticker"
            open={addSheet}
            onOpenChange={setAddSheet}
            onClose={() => adding.setProblem(null)}
            saving={adding.saving}
          >
            {(done) => (
              <HoldingForm
                saving={adding.saving}
                problem={adding.problem}
                onProblem={adding.setProblem}
                onSave={closing((input) => adding.act(() => client.addHolding.mutate(input)), done)}
              />
            )}
          </FormOnDemand>
          {/* The sheet closes once saved; what the form was still saying is said here. */}
          {phone && !addSheet && <Messages problem={adding.problem} notice={null} />}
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
