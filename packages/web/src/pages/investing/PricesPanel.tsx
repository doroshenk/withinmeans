import {
  dollarText,
  formatMoney,
  MAX_SHARE_PRICE_CENTS,
  parseDollars,
  priceGroups,
  priceUpdatedText,
  type HoldingItem,
} from '@withinmeans/domain';
import { useId } from 'react';
import { PRICE_PROBLEM } from '../accounts/HoldingForm';
import { Messages } from './Messages';
import type { TabProps } from './OptionsTab';
import { useAct } from './useAct';

/** Spec §5.5: the prices the reinvest suggestions use, and when each was updated. */
export function PricesPanel({
  data,
  client,
  changeable,
  reload,
  onAccounts,
}: TabProps & { onAccounts: () => void }) {
  const id = useId();
  const { act, problem, setProblem, notice } = useAct(reload);
  const groups = priceGroups(data.holdings);

  const commit = (holding: HoldingItem, box: HTMLInputElement) => {
    const priceCents = parseDollars(box.value);
    if (priceCents === undefined || priceCents < 0 || priceCents > MAX_SHARE_PRICE_CENTS) {
      setProblem(PRICE_PROBLEM);
      box.value = dollarText(holding.priceCents);
      return;
    }
    if (priceCents === holding.priceCents) return;
    void act(() => client.updateHolding.mutate({ id: holding.id, priceCents })).then((saved) => {
      if (!saved) box.value = dollarText(holding.priceCents);
    });
  };

  return (
    <section className="prices" aria-labelledby={`${id}-title`}>
      <div className="card-head">
        <h3 id={`${id}-title`}>Current prices used for reinvest suggestions</h3>
        <p className="help">
          Suggestions buy as many different tickers as possible first, then as many shares as
          possible.
        </p>
      </div>
      <Messages problem={problem} notice={notice} />
      {groups.length === 0 && (
        <p className="help">
          Add prices to get suggestions.{' '}
          {changeable && (
            <a
              href="/accounts"
              onClick={(event) => {
                event.preventDefault();
                onAccounts();
              }}
            >
              Add holdings on Accounts
            </a>
          )}
        </p>
      )}
      {groups.map((group) => (
        <div key={group.label} className="price-group">
          <span className="price-group-label">{group.label}</span>
          <ul>
            {group.holdings.map((holding) => (
              <li key={holding.id}>
                <strong>{holding.ticker}</strong>
                {changeable ? (
                  <input
                    // A new box when the saved price changes, so it shows what is saved.
                    key={holding.priceCents}
                    type="text"
                    inputMode="decimal"
                    aria-label={`${holding.ticker} price`}
                    defaultValue={dollarText(holding.priceCents)}
                    onBlur={(e) => commit(holding, e.currentTarget)}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  />
                ) : (
                  <span>{formatMoney(holding.priceCents)}</span>
                )}
                <small>{priceUpdatedText(holding.priceUpdatedOn, data.today)}</small>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
