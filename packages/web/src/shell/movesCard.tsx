import {
  BUCKETS,
  formatMoney,
  movesCard,
  type IncomeData,
  type MovesCard,
} from '@withinmeans/domain';
import { createContext, useContext, useEffect, useId, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useCan } from '../permissions';
import type { IncomeClient } from '../pages/investing/types';
import { useQuickAdd } from './quickAdd/context';
import type { Route } from './Shell';

type Client = Pick<IncomeClient, 'incomePage'>;

interface Moves {
  client: Client;
  /** Counts the changes made on a page, so the card reads again. */
  changes: number;
  noteChanged: () => void;
}

const MovesContext = createContext<Moves | null>(null);

export function MovesProvider({ client, children }: { client: Client; children: ReactNode }) {
  const [changes, setChanges] = useState(0);
  const value = useMemo(
    () => ({ client, changes, noteChanged: () => setChanges((n) => n + 1) }),
    [client, changes],
  );
  return <MovesContext.Provider value={value}>{children}</MovesContext.Provider>;
}

const nothingToNote = () => {};

/** Says something that changes the money moves was saved. */
export function useNoteMovesChanged(): () => void {
  return useContext(MovesContext)?.noteChanged ?? nothingToNote;
}

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: IncomeData };

/** Spec §5.4: the sidebar's "This week's money moves". */
export function MovesCardPanel({
  route,
  onNavigate,
}: {
  route: Route;
  onNavigate: (route: Route) => void;
}) {
  const moves = useContext(MovesContext);
  const can = useCan();
  const saves = useQuickAdd()?.saves ?? 0;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const client = moves?.client;
  const changes = moves?.changes ?? 0;
  const id = useId();

  // Read again on every page change: prices, splits and income change elsewhere.
  useEffect(() => {
    if (client === undefined) return;
    let cancelled = false;
    const read = async () => client.incomePage.query({});
    read().then(
      (data) => !cancelled && setLoad({ kind: 'ready', data }),
      () => !cancelled && setLoad({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [client, changes, saves, route]);

  const link = (to: Route, text: string) => (
    <a
      href={`/${to}`}
      className="moves-card-link"
      onClick={(event) => {
        event.preventDefault();
        onNavigate(to);
      }}
    >
      {text}
    </a>
  );

  return (
    <section className="moves-card" aria-labelledby={`${id}-title`}>
      <p id={`${id}-title`} className="moves-card-note">
        This week&apos;s money moves
      </p>
      {load.kind === 'error' && <p className="moves-card-note">Couldn’t load your moves.</p>}
      {load.kind === 'ready' && (
        <CardBody card={movesCard(load.data)} link={link} changeable={can.write} />
      )}
    </section>
  );
}

function CardBody({
  card,
  link,
  changeable,
}: {
  card: MovesCard;
  link: (to: Route, text: string) => ReactNode;
  /** A view-only member isn't asked to set anything up. */
  changeable: boolean;
}) {
  if (card.kind === 'ready') {
    return (
      <>
        <p>
          <strong>{`Week ${card.week} · ${card.range}`}</strong>
        </p>
        <span className="moves-card-bar" aria-hidden="true">
          {[0, 1, 2, 3].map((n) => (
            <span key={n} className={n < card.doneCount ? 'done' : undefined} />
          ))}
        </span>
        <p className="moves-card-note">
          {`${card.doneCount} of ${BUCKETS.length} done · `}
          <strong>{formatMoney(card.readyCents)}</strong>
          {' ready to move'}
        </p>
        {link('weekly-allocation', 'Go to this week →')}
      </>
    );
  }
  let note = 'Moves appear once you log investment income.';
  let to = link('investment-income', 'Log income →');
  if (card.kind === 'no-splits') {
    note = 'Set your splits to see your moves.';
    to = link('allocation', 'Set splits →');
  } else if (card.kind === 'not-started') {
    note = `Start ${card.month} to check off moves.`;
    to = link('bills', 'Open the month →');
  }
  return (
    <>
      <p>
        <strong>Nothing to move yet</strong>
      </p>
      <p className="moves-card-note">{note}</p>
      {changeable && to}
    </>
  );
}
