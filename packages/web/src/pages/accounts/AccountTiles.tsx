import { formatMoney, owedNote, subCents } from '@withinmeans/domain';
import type { AccountsSummaryData } from './types';

/** The tiles at the top of design/Accounts.png. There is a Cash one only with a cash account. */
export function AccountTiles({ summary }: { summary: AccountsSummaryData }) {
  const tiles = [
    { label: 'Checking', cents: summary.checkingCents },
    { label: 'Savings', cents: summary.savingsCents },
    ...(summary.cashCents === null ? [] : [{ label: 'Cash', cents: summary.cashCents }]),
    { label: 'Brokerage', cents: summary.brokerageCents },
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
