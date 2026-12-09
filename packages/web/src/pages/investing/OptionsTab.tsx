import {
  formatMoney,
  formatMonthDay,
  incomeMonth,
  optionsMonth,
  type IncomeData,
  type OptionTradeRow,
} from '@withinmeans/domain';
import { useState, type ReactNode } from 'react';
import { ConfirmDelete } from './ConfirmDelete';
import { Messages } from './Messages';
import { TradeActions, type TradeChange } from './TradeActions';
import { TradeLogForm } from './TradeLogForm';
import type { IncomeClient } from './types';
import { useAct } from './useAct';
import { FormSheet } from '../../shell/FormSheet';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'closed', label: 'Closed out' },
] as const;

type Filter = (typeof FILTERS)[number]['id'];

export interface TabProps {
  data: IncomeData;
  client: IncomeClient;
  /** False for a view-only member and a closed month. */
  changeable: boolean;
  reload: () => Promise<void>;
}

/** Spec §6.6, the Options tab. */
export function OptionsTab({
  data,
  client,
  changeable,
  reload,
  logging,
  onLogging,
  onAccounts,
}: TabProps & {
  logging: boolean;
  onLogging: (logging: boolean) => void;
  onAccounts: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [assigned, setAssigned] = useState<string | null>(null);
  const { act, saving, problem, setProblem, notice } = useAct(reload);
  const month = optionsMonth(data);
  const rows = month.rows.filter((r) => filter === 'all' || r.closedOut === (filter === 'closed'));
  const stats = [
    { label: 'Premium collected', value: formatMoney(month.collectedCents) },
    { label: 'Paid to close', value: formatMoney(month.paidCents) },
    { label: 'Net kept this month', value: formatMoney(month.netCents) },
    {
      label: 'Still open',
      value: `${month.openCount} ${month.openCount === 1 ? 'trade' : 'trades'}`,
    },
  ];

  const send = async (id: string, change: TradeChange): Promise<string | null> => {
    if (change.action === 'expired') await client.expireOptionTrade.mutate({ id });
    if (change.action === 'closed') {
      const { date, costCents } = change;
      await client.closeOptionTrade.mutate({ id, date, costCents });
    }
    if (change.action === 'rolled') await client.rollOptionTrade.mutate({ id, ...change.roll });
    if (change.action !== 'assigned') return null;
    const result = await client.assignOptionTrade.mutate({ id, date: change.date });
    return result.prompt?.text ?? null;
  };

  const save = async (id: string, change: TradeChange) => {
    let prompt: string | null = null;
    const saved = await act(async () => {
      prompt = await send(id, change);
    }, 'Saved the trade.');
    if (!saved) return;
    setAssigned(prompt);
    setOpenId(null);
  };

  return (
    <>
      <div className="card-head">
        <h2>Options premiums</h2>
        <p className="help">Log the premium you collected when you opened each trade</p>
      </div>
      {changeable && !logging && (
        <button type="button" className="add-dashed" onClick={() => onLogging(true)}>
          + Log an options premium
        </button>
      )}
      <Messages problem={problem} notice={notice} />
      {changeable && logging && (
        <TradeLogForm
          today={data.today}
          saving={saving}
          onProblem={setProblem}
          onCancel={() => {
            setProblem(null);
            onLogging(false);
          }}
          onSave={(input) =>
            void act(
              () => client.logOptionTrade.mutate(input),
              `Logged ${formatMoney(input.premiumCents)} from ${input.ticker}.`,
            ).then((saved) => saved && onLogging(false))
          }
        />
      )}
      {assigned !== null && (
        <p role="status" className="notice">
          <span>{assigned}</span>
          <a
            href="/accounts"
            onClick={(event) => {
              event.preventDefault();
              onAccounts();
            }}
          >
            Record the shares on Accounts
          </a>
        </p>
      )}
      <dl className="stats">
        {stats.map((stat) => (
          <div key={stat.label}>
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
      <p className="help">
        Premium counts as income the day you open a trade. Anything you pay to close or roll is
        subtracted in the week you pay it, so the money moves stay accurate.
      </p>
      <div className="filter-chips" role="group" aria-label="Show trades">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={f.id === filter}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="help">{filter === 'closed' ? 'No trades closed out' : 'No open trades'}</p>
      ) : (
        <ul className="trade-list">
          {rows.map((row) => (
            <TradeRow
              key={row.trade.id}
              row={row}
              changeable={changeable}
              saving={saving}
              expanded={openId === row.trade.id}
              onToggle={() => {
                setProblem(null);
                setOpenId((now) => (now === row.trade.id ? null : row.trade.id));
              }}
              onDelete={() =>
                void act(
                  () => client.removeOptionTrade.mutate({ id: row.trade.id }),
                  `Deleted the ${row.trade.ticker} trade.`,
                )
              }
            >
              <FormSheet
                title={`Update ${row.trade.ticker} ${row.trade.kind}, opened ${formatMonthDay(row.trade.openDate)}`}
                saving={saving}
                problem={problem}
                onClose={() => setOpenId(null)}
              >
                <TradeActions
                  trade={row.trade}
                  today={data.today}
                  saving={saving}
                  onProblem={setProblem}
                  onCancel={() => setOpenId(null)}
                  onSave={(change) => void save(row.trade.id, change)}
                />
              </FormSheet>
            </TradeRow>
          ))}
        </ul>
      )}
      <p className="tab-total">
        <span>Options premiums total</span>
        <strong>{formatMoney(incomeMonth(data).income.totals.options)}</strong>
      </p>
    </>
  );
}

function TradeRow({
  row,
  changeable,
  saving,
  expanded,
  onToggle,
  onDelete,
  children,
}: {
  row: OptionTradeRow;
  changeable: boolean;
  saving: boolean;
  expanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  const { trade } = row;
  const opened = formatMonthDay(trade.openDate);
  const name = `${trade.ticker} ${trade.kind}, opened ${opened}`;
  return (
    <li className={expanded ? 'trade-row trade-row-open' : 'trade-row'} aria-label={name}>
      <div className="trade-line">
        <div className="trade-what">
          <p>
            <strong>{trade.ticker}</strong>{' '}
            <span className="kind-chip">{trade.kind === 'put' ? 'Put' : 'Call'}</span>{' '}
            <span>{`${formatMoney(trade.strikeCents)} · ${trade.contracts}×`}</span>
          </p>
          <p className="help">{`Opened ${opened} · expires ${formatMonthDay(trade.expiration)}`}</p>
        </div>
        <span className={row.closedOut ? 'chip chip-closed' : 'chip'}>{row.statusLabel}</span>
        <div className="trade-amount">
          <strong>{formatMoney(row.keptCents)}</strong>
          <span className="help">{row.caption}</span>
        </div>
        {changeable && (
          <div className="trade-buttons">
            {!row.closedOut && (
              <button
                type="button"
                className="button button-quiet"
                aria-label={`Update ${name}`}
                aria-expanded={expanded}
                onClick={onToggle}
              >
                {expanded ? 'Close panel' : 'Update'}
              </button>
            )}
            <ConfirmDelete
              label={`Delete ${name}`}
              question={`Delete this ${trade.ticker} trade?`}
              disabled={saving}
              onDelete={onDelete}
            />
          </div>
        )}
      </div>
      {changeable && expanded && !row.closedOut && children}
    </li>
  );
}
