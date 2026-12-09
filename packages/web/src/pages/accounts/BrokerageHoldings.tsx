import {
  HOLDING_PAY_LABELS,
  MAX_SHARE_PRICE_CENTS,
  brokerageSummary,
  dollarText,
  formatMoney,
  parseDollars,
  parseShares,
  priceUpdatedText,
  shareTenthsText,
  sharesText,
} from '@withinmeans/domain';
import { useId, useState } from 'react';
import { apiErrorMessage } from '../../auth/errors';
import { HoldingForm, PRICE_PROBLEM, SHARES_PROBLEM } from './HoldingForm';
import { TradeForm } from './TradeForm';
import type {
  HoldingView,
  HoldingsClient,
  HoldingsData,
  NewHoldingInput,
  TradeInput,
} from './types';
import { closing, FormOnDemand } from '../../shell/FormSheet';

const RELOAD_ERROR = 'Saved, but this page couldn’t refresh. Reload it before trying again.';

export interface BrokerageHoldingsProps {
  data: HoldingsData;
  client: HoldingsClient;
  /** False for a view-only member. */
  changeable: boolean;
  /** Fetches what the server has now. */
  reload: () => Promise<void>;
}

type Report = (problem: string | null) => void;

/** Spec §6.5, design/Accounts.png: the brokerage holdings table, the buy/sell form and the cash. */
export function BrokerageHoldings({ data, client, changeable, reload }: BrokerageHoldingsProps) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tableProblem, setTableProblem] = useState<string | null>(null);
  const [tradeProblem, setTradeProblem] = useState<string | null>(null);
  const [addProblem, setAddProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const summary = brokerageSummary(data.holdings, data.cashCents);

  /** Runs one change, then shows what the server now has. Resolves true once it is saved. */
  const act = async (
    change: () => Promise<unknown>,
    report: Report,
    saved?: string,
  ): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    setNotice(null);
    setTableProblem(null);
    setTradeProblem(null);
    setAddProblem(null);
    try {
      await change();
    } catch (error) {
      report(apiErrorMessage(error));
      setSaving(false);
      return false;
    }
    // The change is saved. If this reload fails, keep what is shown.
    try {
      await reload();
      if (saved !== undefined) setNotice(saved);
    } catch {
      // On the card, not in the form: a phone's sheet closes once the change is saved.
      setTableProblem(RELOAD_ERROR);
    }
    setSaving(false);
    return true;
  };

  const commitShares = (holding: HoldingView, box: HTMLInputElement) => {
    const sharesMicro = parseShares(box.value);
    if (sharesMicro === undefined) {
      setTableProblem(SHARES_PROBLEM);
      box.value = sharesText(holding.sharesMicro);
      return;
    }
    if (sharesMicro === holding.sharesMicro) return;
    void act(() => client.updateHolding.mutate({ id: holding.id, sharesMicro }), setTableProblem);
  };

  const commitPrice = (holding: HoldingView, box: HTMLInputElement) => {
    const priceCents = parseDollars(box.value);
    if (priceCents === undefined || priceCents < 0 || priceCents > MAX_SHARE_PRICE_CENTS) {
      setTableProblem(PRICE_PROBLEM);
      box.value = dollarText(holding.priceCents);
      return;
    }
    if (priceCents === holding.priceCents) return;
    void act(() => client.updateHolding.mutate({ id: holding.id, priceCents }), setTableProblem);
  };

  const addHolding = (input: NewHoldingInput) =>
    act(() => client.addHolding.mutate(input), setAddProblem, `Added ${input.ticker}.`);

  const recordTrade = (input: TradeInput) =>
    act(
      () => client.recordShareTrade.mutate(input),
      setTradeProblem,
      `Recorded the ${input.side === 'buy' ? 'buy' : 'sale'} of ${sharesText(input.sharesMicro)} ${input.ticker}.`,
    );

  const remove = (holding: HoldingView) => {
    setConfirming(null);
    void act(
      () => client.removeHolding.mutate({ id: holding.id }),
      setTableProblem,
      `Removed ${holding.ticker}.`,
    );
  };

  return (
    <section className="card brokerage" aria-labelledby={`${id}-title`}>
      <div className="card-head">
        <h2 id={`${id}-title`}>Brokerage holdings</h2>
        <p className="holdings-totals" aria-label="Brokerage totals">
          <span>
            Holdings <strong>{formatMoney(summary.holdingsCents)}</strong>
          </span>
          <span>
            Cash <strong>{formatMoney(summary.cashCents)}</strong>
          </span>
          <span>
            Total <strong>{formatMoney(summary.totalCents)}</strong>
          </span>
        </p>
      </div>
      <p className="help">
        Shares × current price makes up your brokerage balance.
        {changeable &&
          ' Record buys and sells so shares and cash stay right, or fix a share count directly in the table.'}
      </p>
      {notice !== null && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {tableProblem !== null && (
        <p role="alert" className="error">
          {tableProblem}
        </p>
      )}

      {changeable && summary.rows.length > 0 && (
        <FormOnDemand
          label="+ Record a buy or sell"
          title="Record a buy or sell"
          onClose={() => setTradeProblem(null)}
          saving={saving}
        >
          {(done) => (
            <TradeForm
              holdings={data.holdings}
              cashCents={data.cashCents}
              today={data.today}
              saving={saving}
              problem={tradeProblem}
              onProblem={setTradeProblem}
              onSave={closing(recordTrade, done)}
            />
          )}
        </FormOnDemand>
      )}

      {summary.rows.length === 0 ? (
        <p className="help">
          No holdings yet.
          {changeable && ' Add the tickers you own, with how they pay, their shares and price.'}
        </p>
      ) : (
        <table className="recurring-table holdings-table" aria-label="Holdings">
          <thead>
            <tr>
              <th scope="col">Ticker</th>
              <th scope="col">Pays</th>
              <th scope="col">Shares owned</th>
              <th scope="col">Current price</th>
              <th scope="col">Value</th>
              <th scope="col">Share of holdings</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">{row.ticker}</th>
                <td data-label="Pays">
                  <span className={`pay-chip pay-${row.payFrequency}`}>
                    {HOLDING_PAY_LABELS[row.payFrequency]}
                  </span>
                </td>
                <td data-label="Shares owned" className="amount">
                  {changeable ? (
                    <input
                      // A new box when the saved count changes, so it shows what is saved.
                      key={`${row.id}-${row.sharesMicro}`}
                      type="text"
                      inputMode="decimal"
                      aria-label={`${row.ticker} shares`}
                      defaultValue={sharesText(row.sharesMicro)}
                      onBlur={(e) => commitShares(row, e.currentTarget)}
                    />
                  ) : (
                    sharesText(row.sharesMicro)
                  )}
                </td>
                <td data-label="Current price" className="amount">
                  {changeable ? (
                    <input
                      key={`${row.id}-${row.priceCents}`}
                      type="text"
                      inputMode="decimal"
                      aria-label={`${row.ticker} price`}
                      defaultValue={dollarText(row.priceCents)}
                      onBlur={(e) => commitPrice(row, e.currentTarget)}
                    />
                  ) : (
                    formatMoney(row.priceCents)
                  )}
                  <small>{priceUpdatedText(row.priceUpdatedOn, data.today)}</small>
                </td>
                <td data-label="Value" className="amount">
                  {formatMoney(row.valueCents)}
                </td>
                <td data-label="Share of holdings">
                  <span className="share-bar" aria-hidden="true">
                    <span style={{ width: `${Math.min(100, row.shareTenths / 10)}%` }} />
                  </span>
                  {shareTenthsText(row.shareTenths)}
                </td>
                <td>
                  {changeable && confirming !== row.id && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove ${row.ticker}`}
                      disabled={saving}
                      onClick={() => setConfirming(row.id)}
                    >
                      <span aria-hidden="true">✕</span>
                    </button>
                  )}
                  {changeable && confirming === row.id && (
                    <div className="bill-confirm">
                      <span>{`Remove ${row.ticker} from your holdings?`}</span>
                      <button
                        type="button"
                        className="button button-quiet"
                        onClick={() => setConfirming(null)}
                      >
                        Keep it
                      </button>
                      <button type="button" className="button" onClick={() => remove(row)}>
                        Yes, remove
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            <tr className="cash-row">
              <th scope="row">Cash</th>
              <td colSpan={3} className="help">
                Reinvest money not spent yet, from your weekly money moves
              </td>
              <td className="amount" data-label="Value">
                {formatMoney(summary.cashCents)}
              </td>
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>
      )}

      {changeable && (
        <FormOnDemand
          label="+ Add a holding"
          title="Add a holding"
          onClose={() => setAddProblem(null)}
          saving={saving}
        >
          {(done) => (
            <HoldingForm
              saving={saving}
              problem={addProblem}
              onProblem={setAddProblem}
              onSave={closing(addHolding, done)}
            />
          )}
        </FormOnDemand>
      )}
      <p className="help">
        Prices are typed in by hand, and are the same ones the reinvest suggestions use. Changing a
        price here changes both.
      </p>
    </section>
  );
}
