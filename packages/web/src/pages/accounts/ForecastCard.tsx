import {
  checkingForecast,
  cushionAmountText,
  dollarText,
  forecastNote,
  forecastVerdict,
  formatMoney,
  formatMonthDay,
  lateLabel,
  laterText,
  monthName,
  nextPayday,
  parseDollars,
  type ForecastData,
  monthOfDate,
} from '@withinmeans/domain';
import { useId, useState } from 'react';
import { Messages } from '../investing/Messages';
import { useAct } from '../investing/useAct';
import type { ForecastClient } from './types';

export interface ForecastCardProps {
  data: ForecastData;
  client: ForecastClient;
  changeable: boolean;
  reload: () => Promise<void>;
}

/** How far along its bar a balance goes, with the cushion's tick. */
function CushionBar({ pct, cushionPct }: { pct: number; cushionPct: number }) {
  return (
    <span className="forecast-bar" aria-hidden="true">
      <span className="forecast-fill" style={{ width: `${pct}%` }} />
      <span className="forecast-tick" style={{ left: `${cushionPct}%` }} />
    </span>
  );
}

/** The least the user wants in checking; saved on leaving the field or pressing Enter. */
function Cushion({ data, client, changeable, reload }: ForecastCardProps) {
  const id = useId();
  const { act, problem, setProblem, notice } = useAct(reload);
  const [draft, setDraft] = useState<string | null>(null);

  if (!changeable) {
    return <p>{`Keep at least ${cushionAmountText(data.cushionCents)} in checking`}</p>;
  }

  const save = async () => {
    if (draft === null) return;
    const cushionCents = parseDollars(draft);
    if (cushionCents === undefined || cushionCents < 0) {
      setProblem('Enter the cushion as a dollar amount, like 1,000.');
      setDraft(null);
      return;
    }
    if (cushionCents !== data.cushionCents) {
      await act(() => client.setCushion.mutate({ cushionCents }));
    }
    setDraft(null);
  };

  return (
    <>
      <p className="forecast-cushion">
        <label htmlFor={id}>Keep at least</label>
        <input
          id={id}
          inputMode="decimal"
          value={draft ?? dollarText(data.cushionCents)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <span>in checking</span>
      </p>
      <Messages problem={problem} notice={notice} />
    </>
  );
}

/** Spec §5.8, design/Accounts.png: will checking cover the rest of the month? */
export function ForecastCard(props: ForecastCardProps) {
  const { data } = props;
  const [late, setLate] = useState(false);
  const forecast = checkingForecast(data, { late });
  const payday = nextPayday(data);
  const month = monthName(monthOfDate(data.today));

  if (forecast === null || data.balanceCents === null) {
    return (
      <section className="card forecast" aria-label="Checking forecast">
        <h2>{`Will checking cover the rest of ${month}?`}</h2>
        <p className="help">Add a checking balance to see the forecast.</p>
      </section>
    );
  }
  const verdict = forecastVerdict(forecast, data);

  return (
    <section className="card forecast" aria-label="Checking forecast">
      <h2>{`Will checking cover the rest of ${month}?`}</h2>
      <p className="help">
        Today’s balance, plus expected deposits, minus unpaid bills and planned card payments, in
        date order, to 2 weeks past the month.
      </p>
      <div className={`forecast-verdict forecast-${verdict.tone}`}>
        <p>
          <strong>{verdict.title}</strong>
        </p>
        <p>{verdict.text}</p>
        {forecast.later !== null && <p>{laterText(forecast.later)}</p>}
      </div>
      <Cushion {...props} />
      {payday !== null && (
        <label className="forecast-late">
          <input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} />
          {lateLabel(payday)}
        </label>
      )}
      <table className="forecast-table">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">What</th>
            <th scope="col">Amount</th>
            <th scope="col">Balance after</th>
            <th scope="col">Vs. your cushion</th>
          </tr>
        </thead>
        <tbody>
          <tr className="forecast-start">
            <td>{formatMonthDay(data.today)}</td>
            <td>Balance today</td>
            <td />
            <td>{formatMoney(data.balanceCents)}</td>
            <td>
              <CushionBar pct={forecast.startBarPct} cushionPct={forecast.cushionPct} />
            </td>
          </tr>
          {forecast.rows.map((row, i) => (
            // Two rows can be alike, and the list is only ever replaced whole.
            <tr key={i}>
              <td>{formatMonthDay(row.date)}</td>
              <td>
                {row.name}
                <small>{row.detail}</small>
              </td>
              <td className={row.amountCents > 0 ? 'forecast-in' : undefined}>
                {`${row.amountCents > 0 ? '+' : ''}${formatMoney(row.amountCents)}`}
              </td>
              <td>{formatMoney(row.balanceCents)}</td>
              <td>
                <CushionBar pct={row.barPct} cushionPct={forecast.cushionPct} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="help">{forecastNote(data.missingCards, data.today, data.nextCardsMissing)}</p>
    </section>
  );
}
