import {
  formatMoney,
  monthName,
  owedNote,
  subCents,
  type Cents,
  monthOfDate,
} from '@withinmeans/domain';
import type { AccountsSummaryData } from './types';

/** The tiles at the top of design/Accounts.png. There is a Cash one only with a cash account. */
export function AccountTiles({
  summary,
  lowestCents,
  primaryName,
}: {
  summary: AccountsSummaryData;
  /** The forecast's lowest point of the rest of the month; undefined with no forecast. */
  lowestCents: Cents | undefined;
  /** Named when there are more checking accounts than the one the forecast is about. */
  primaryName: string | undefined;
}) {
  const tiles = [
    {
      label: 'Checking',
      cents: summary.checkingCents,
      ...(lowestCents !== undefined && {
        note: `${primaryName === undefined ? 'Lowest' : `${primaryName} lowest`} this month ${formatMoney(lowestCents)}`,
      }),
    },
    {
      label: 'Savings',
      cents: summary.savingsCents,
      note: `+${formatMoney(summary.savingsMovedCents)} moved in ${monthName(monthOfDate(summary.today))}`,
    },
    ...(summary.cashCents === null ? [] : [{ label: 'Cash', cents: summary.cashCents }]),
    {
      label: 'Brokerage',
      cents: summary.brokerageCents,
      note: `${formatMoney(summary.holdingsCents)} holdings + ${formatMoney(summary.brokerageCashCents)} cash`,
    },
    {
      label: 'Owed on cards',
      cents: subCents(0, summary.owedCents),
      note: owedNote(summary.statementCount, summary.missingCards),
    },
    { label: 'Net total', cents: summary.netCents, note: 'Accounts minus card balances' },
  ];

  return (
    <ul className="tiles account-tiles" aria-label="Totals">
      {tiles.map((tile) => (
        <li
          key={tile.label}
          className={tile.label === 'Net total' ? 'tile account-tile-net' : 'tile'}
        >
          <p className="tile-label">{tile.label}</p>
          <p className="tile-value">{formatMoney(tile.cents)}</p>
          {tile.note !== undefined && <p className="tile-note">{tile.note}</p>}
        </li>
      ))}
    </ul>
  );
}
