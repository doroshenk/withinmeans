import {
  INCOME_TYPES,
  monthLabel,
  splitHistory,
  splitNumbersText,
  type SplitSettingItem,
} from '@withinmeans/domain';
import { useId } from 'react';

const HEADINGS = {
  options: 'Options premiums',
  weekly: 'Weekly & daily',
  monthly: 'Monthly dividends',
  quarterly: 'Quarterly dividends',
} as const;

/** Spec §5.2: each month's splits, newest first. */
export function SplitHistory({
  settings,
  currentYm,
}: {
  settings: readonly SplitSettingItem[];
  currentYm: string;
}) {
  const id = useId();
  return (
    <section className="card split-history">
      <h2 id={id}>Splits by month</h2>
      <p>
        Each month keeps the splits it started with, so changing them never rewrites past months.
      </p>
      <div className="split-history-scroll">
        <table aria-labelledby={id}>
          <thead>
            <tr>
              <th scope="col">Month</th>
              {INCOME_TYPES.map((type) => (
                <th key={type} scope="col">
                  {HEADINGS[type]}
                </th>
              ))}
              <th scope="col">Note</th>
            </tr>
          </thead>
          <tbody>
            {splitHistory(settings, currentYm).map((row) => (
              <tr key={row.ym} className={row.upcoming ? 'split-upcoming' : undefined}>
                <th scope="row">{monthLabel(row.ym)}</th>
                {INCOME_TYPES.map((type) => (
                  <td key={type} data-label={HEADINGS[type]}>
                    {splitNumbersText(row.splits[type])}
                  </td>
                ))}
                <td className="split-note">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        Numbers are Savings · Checking · Reinvest weekly · Reinvest monthly, in percent.
      </small>
    </section>
  );
}
