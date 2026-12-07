import {
  addMonths,
  allPayingTickers,
  dividendIncomeType,
  formatMoney,
  formatShortDate,
  monthName,
  paychecksWaiting,
  quickAddPreviewText,
  quickAddSectionName,
  shareValueCents,
  type IncomeData,
  type QuickAddSection,
  type QuickAddType,
} from '@withinmeans/domain';
import { useState, type ReactNode } from 'react';
import { GENERIC_ERROR } from '../../auth/errors';
import { TradeForm } from '../../pages/accounts/TradeForm';
import { UpdateBalanceForm } from '../../pages/accounts/UpdateBalanceForm';
import { CardStatementForm } from '../../pages/bills/CardStatementForm';
import { OneTimeBillForm } from '../../pages/bills/OneTimeBillForm';
import { OtherIncomeForm } from '../../pages/income/OtherIncomeForm';
import { PaymentForm } from '../../pages/investing/PaymentForm';
import { TradeLogForm } from '../../pages/investing/TradeLogForm';
import { ReceivedForm } from '../../pages/paychecks/ReceivedForm';
import type { QuickAdd } from './context';
import { useLists, type Lists } from './useLists';

/** An entry to save: how to save it, what to call it and, if it can be, how to take it back. */
export interface NewEntry {
  type: QuickAddType;
  name: string;
  amountCents: number;
  /** "YYYY-MM-DD": the date that decides its week and month. */
  date: string;
  /** The Investment income tab it is on. */
  section?: QuickAddSection;
  save: () => Promise<unknown>;
  /** Given what saving answered; undefined when the entry cannot be removed. */
  undo?: (saved: unknown) => (() => Promise<unknown>) | undefined;
}

export interface PanelProps {
  quickAdd: QuickAdd;
  saving: boolean;
  problem: string | null;
  onProblem: (problem: string | null) => void;
  /** Resolves true once saved. */
  onSave: (entry: NewEntry) => Promise<boolean>;
  onClose: () => void;
  /** Leaves Quick Add for a page. */
  onGo: (route: 'bills' | 'recurring' | 'accounts') => void;
}

/** Removes the row whose id saving answered with. */
const removeById =
  (remove: (input: { id: string }) => Promise<unknown>) =>
  (saved: unknown): (() => Promise<unknown>) | undefined => {
    const id = (saved as { id?: unknown } | null)?.id;
    return typeof id === 'string' ? () => remove({ id }) : undefined;
  };

function Loaded<T>({ lists, children }: { lists: Lists<T>; children: (data: T) => ReactNode }) {
  if (lists.kind === 'loading') return <p role="status">Loading…</p>;
  if (lists.kind === 'error') return <p role="alert">{GENERIC_ERROR}</p>;
  return <>{children(lists.data)}</>;
}

const Preview = ({ text }: { text: string | null }) =>
  text === null ? null : <p className="qa-preview">{text}</p>;

/** For the forms that leave showing their problem to whoever holds them. */
const Problem = ({ problem }: { problem: string | null }) =>
  problem === null ? null : (
    <p role="alert" className="error">
      {problem}
    </p>
  );

/** "Add one on …", for a form with nothing to pick from. */
const PageLink = ({ href, name, onGo }: { href: string; name: string; onGo: () => void }) => (
  <a
    href={href}
    onClick={(event) => {
      event.preventDefault();
      onGo();
    }}
  >
    {name}
  </a>
);

/** The tab a ticker's payments are on. */
function tickerSection(data: IncomeData, ticker: string): QuickAddSection | undefined {
  const holding = data.holdings.find((h) => h.ticker === ticker);
  return holding === undefined
    ? undefined
    : (dividendIncomeType(holding.payFrequency) ?? undefined);
}

export function BillPanel(props: PanelProps) {
  const { quickAdd, saving, problem, onProblem, onSave, onClose, onGo } = props;
  const { client } = quickAdd;
  const lists = useLists(() => client.billsPage.query({}));
  /** A new form after each save, so it starts empty. */
  const [round, setRound] = useState(0);

  return (
    <Loaded lists={lists}>
      {(data) => (
        <>
          <OneTimeBillForm
            key={round}
            bill={undefined}
            ym={data.ym}
            today={data.today}
            categories={data.categories}
            saving={saving}
            problem={problem}
            onProblem={onProblem}
            onCancel={onClose}
            autoFocus={false}
            destination={(date, category) => (
              <Preview text={quickAddPreviewText('bill', date, category)} />
            )}
            onSave={(fields, paid) =>
              void onSave({
                type: 'bill',
                name: fields.name,
                amountCents: fields.amountCents,
                date: fields.dueDate,
                save: () => client.addBill.mutate({ ...fields, paid }),
                undo: removeById((input) => client.removeBill.mutate(input)),
              }).then((saved) => saved && setRound((n) => n + 1))
            }
          />
          <p className="qa-aside">
            Happens every month?{' '}
            <a
              href="/recurring"
              onClick={(event) => {
                event.preventDefault();
                onGo('recurring');
              }}
            >
              Add it as a recurring bill
            </a>
          </p>
        </>
      )}
    </Loaded>
  );
}

export function IncomePanel({ quickAdd, saving, problem, onProblem, onSave }: PanelProps) {
  const { client } = quickAdd;
  const lists = useLists(() => client.otherIncome.query({}));

  return (
    <Loaded lists={lists}>
      {(data) => (
        <OtherIncomeForm
          sourceRef={null}
          today={data.today}
          accounts={data.accounts}
          recent={data.recent}
          saving={saving}
          problem={problem}
          onProblem={onProblem}
          destination={(date) => <Preview text={quickAddPreviewText('income', date)} />}
          onSave={(input) =>
            onSave({
              type: 'income',
              name: input.source,
              amountCents: input.amountCents,
              date: input.date,
              save: () => client.addOtherIncome.mutate(input),
              undo: removeById((row) => client.removeOtherIncome.mutate(row)),
            })
          }
        />
      )}
    </Loaded>
  );
}

export function PaycheckPanel(props: PanelProps) {
  const { quickAdd, saving, problem, onProblem, onSave, onClose } = props;
  const { client } = quickAdd;
  const [picked, setPicked] = useState<string | null>(null);
  /** Marked since `from` was loaded, so not offered again if the list cannot be reloaded. */
  const [marked, setMarked] = useState<{ from: unknown; ids: string[] }>({ from: null, ids: [] });
  const lists = useLists(async () => {
    const current = await client.paychecksPage.query({});
    const others = await Promise.all(
      [-1, 1].map((step) => client.paychecksPage.query({ ym: addMonths(current.ym, step) })),
    );
    return paychecksWaiting([current, ...others]);
  });

  return (
    <Loaded lists={lists}>
      {(loaded) => {
        const hidden = marked.from === loaded ? marked.ids : [];
        const waiting = loaded.filter((p) => !hidden.includes(p.id));
        const pay = waiting.find((p) => p.id === picked) ?? waiting[0];
        if (pay === undefined) {
          return <p>No paycheck is waiting to be marked in the months you have started.</p>;
        }
        return (
          <>
            <div className="field">
              <label htmlFor="qa-paycheck">Paycheck</label>
              <select
                id="qa-paycheck"
                value={pay.id}
                onChange={(e) => {
                  onProblem(null);
                  setPicked(e.target.value);
                }}
              >
                {waiting.map((p) => (
                  <option key={p.id} value={p.id}>
                    {`${formatShortDate(p.expectedDate)} · ${p.scheduleName} · ${formatMoney(p.expectedCents)}`}
                  </option>
                ))}
              </select>
            </div>
            {problem !== null && (
              <p role="alert" className="error">
                {problem}
              </p>
            )}
            <ReceivedForm
              // A new form for each paycheck, which leaves the focus where it is.
              key={pay.id}
              autoFocus={false}
              pay={pay}
              saving={saving}
              onProblem={onProblem}
              onCancel={onClose}
              onSave={async (value) => {
                const saved = await onSave({
                  type: 'paycheck',
                  name: `${pay.scheduleName} paycheck`,
                  amountCents: value.receivedCents,
                  // A paycheck belongs to the month it was expected in.
                  date: pay.expectedDate,
                  save: () => client.markPaycheckReceived.mutate({ id: pay.id, ...value }),
                  undo: () => () => client.unmarkPaycheckReceived.mutate({ id: pay.id }),
                });
                if (saved) setMarked({ from: loaded, ids: [...hidden, pay.id] });
              }}
            />
            <Preview text={quickAddPreviewText('paycheck', pay.expectedDate)} />
          </>
        );
      }}
    </Loaded>
  );
}

export function CardPanel(props: PanelProps) {
  const { quickAdd, saving, problem, onProblem, onSave, onClose, onGo } = props;
  const { client } = quickAdd;
  const lists = useLists(() => client.billsPage.query({}));
  const [picked, setPicked] = useState<string | null>(null);
  /** The date typed into a form, for the preview below it. */
  const [typed, setTyped] = useState<{ form: string; date: string } | null>(null);

  return (
    <Loaded lists={lists}>
      {(data) => {
        if (data.status === 'closed') {
          return <p>{monthName(data.ym)} is closed, so its card balances can’t be changed.</p>;
        }
        // The chosen card, else the first still to be entered, else the first.
        const card =
          data.cards.find((c) => c.cardId === picked) ??
          data.cards.find((c) => c.statement === null) ??
          data.cards[0];
        if (card === undefined) {
          return (
            <p>
              No credit cards yet.{' '}
              <a
                href="/bills"
                onClick={(event) => {
                  event.preventDefault();
                  onGo('bills');
                }}
              >
                Add one on Bills & cash flow
              </a>
            </p>
          );
        }
        // A new form when the card or what is saved for it changes.
        const formKey = `${card.cardId} ${card.dueDate} ${JSON.stringify(card.statement)}`;
        return (
          <>
            <CardStatementForm
              key={formKey}
              card={card}
              cards={data.cards}
              ym={data.ym}
              saving={saving}
              problem={problem}
              onProblem={onProblem}
              onPick={(cardId) => {
                onProblem(null);
                // The next form starts from its card's own date.
                setTyped(null);
                setPicked(cardId);
              }}
              onDueDate={(date) => setTyped({ form: formKey, date })}
              onCancel={onClose}
              onSave={(input) =>
                void onSave({
                  type: 'card',
                  name: `${card.nickname} balance`,
                  amountCents: input.plannedPaymentCents,
                  date: input.dueDate ?? card.dueDate,
                  save: () => client.saveCardStatement.mutate(input),
                }).then((saved) => {
                  // Stay on this card, to show what is now saved.
                  if (saved) setPicked(card.cardId);
                })
              }
            />
            <Preview
              text={quickAddPreviewText(
                'card',
                typed?.form === formKey ? typed.date : card.dueDate,
              )}
            />
          </>
        );
      }}
    </Loaded>
  );
}

export function DividendPanel({ quickAdd, saving, problem, onProblem, onSave, onGo }: PanelProps) {
  const { client } = quickAdd;
  const lists = useLists(() => client.incomePage.query({}));

  return (
    <Loaded lists={lists}>
      {(data) => {
        const tickers = allPayingTickers(data);
        if (tickers.length === 0) {
          return (
            <p>
              No ticker that pays yet.{' '}
              <PageLink href="/accounts" name="Add one on Accounts" onGo={() => onGo('accounts')} />
            </p>
          );
        }
        return (
          <>
            <Problem problem={problem} />
            <PaymentForm
              data={data}
              tickers={tickers}
              saving={saving}
              focusSignal={0}
              onProblem={onProblem}
              destination={(date, ticker) => {
                const section = tickerSection(data, ticker);
                return (
                  <Preview
                    text={quickAddPreviewText(
                      'dividend',
                      date,
                      section && quickAddSectionName(section),
                    )}
                  />
                );
              }}
              onSave={(input) => {
                const section = tickerSection(data, input.ticker);
                return onSave({
                  type: 'dividend',
                  name: `${input.ticker} dividend`,
                  amountCents: input.amountCents,
                  date: input.date,
                  ...(section !== undefined && { section }),
                  save: () => client.logDividend.mutate(input),
                  undo: removeById((row) => client.removeDividend.mutate(row)),
                });
              }}
            />
          </>
        );
      }}
    </Loaded>
  );
}

export function OptionsPanel({
  quickAdd,
  saving,
  problem,
  onProblem,
  onSave,
  onClose,
}: PanelProps) {
  const { client } = quickAdd;
  const lists = useLists(() => client.incomePage.query({}));
  /** A new form after each save, so it starts empty. */
  const [round, setRound] = useState(0);

  return (
    <Loaded lists={lists}>
      {(data) => (
        <>
          <Problem problem={problem} />
          <TradeLogForm
            key={round}
            today={data.today}
            saving={saving}
            onProblem={onProblem}
            onCancel={onClose}
            destination={(date) => (
              <Preview
                text={quickAddPreviewText('options', date, quickAddSectionName('options'))}
              />
            )}
            onSave={(input) =>
              void onSave({
                type: 'options',
                name: `${input.ticker} ${input.kind}`,
                amountCents: input.premiumCents,
                date: input.openDate,
                section: 'options',
                save: () => client.logOptionTrade.mutate(input),
                undo: removeById((row) => client.removeOptionTrade.mutate(row)),
              }).then((saved) => saved && setRound((n) => n + 1))
            }
          />
        </>
      )}
    </Loaded>
  );
}

export function AccountPanel({ quickAdd, saving, problem, onProblem, onSave }: PanelProps) {
  const { client } = quickAdd;
  const lists = useLists(() => client.balancesPage.query());

  return (
    <Loaded lists={lists}>
      {(data) =>
        data.accounts.length === 0 ? (
          <p>No checking, savings or cash account yet.</p>
        ) : (
          <>
            <Problem problem={problem} />
            <UpdateBalanceForm
              accounts={data.accounts}
              categories={data.categories}
              today={data.today}
              saving={saving}
              onProblem={onProblem}
              destination={(date) => <Preview text={quickAddPreviewText('account', date)} />}
              onSave={(input, account) =>
                onSave({
                  type: 'account',
                  name: `${account.name} balance`,
                  amountCents: input.balanceCents,
                  date: input.date,
                  // A refused difference means the figures moved: show the current ones.
                  save: () =>
                    client.updateBalance.mutate(input).catch((error: unknown) => {
                      lists.reload();
                      throw error;
                    }),
                })
              }
            />
          </>
        )
      }
    </Loaded>
  );
}

export function TradePanel({ quickAdd, saving, problem, onProblem, onSave, onGo }: PanelProps) {
  const { client } = quickAdd;
  const lists = useLists(() => client.holdingsPage.query());

  return (
    <Loaded lists={lists}>
      {(data) =>
        data.holdings.length === 0 ? (
          <p>
            No holdings yet.{' '}
            <PageLink href="/accounts" name="Add one on Accounts" onGo={() => onGo('accounts')} />
          </p>
        ) : (
          <TradeForm
            holdings={data.holdings}
            cashCents={data.cashCents}
            today={data.today}
            saving={saving}
            problem={problem}
            onProblem={onProblem}
            destination={(date) => <Preview text={quickAddPreviewText('trade', date)} />}
            onSave={(input) =>
              onSave({
                type: 'trade',
                name: `${input.ticker} ${input.side === 'buy' ? 'buy' : 'sale'}`,
                amountCents: shareValueCents(input.sharesMicro, input.priceCents),
                date: input.date,
                save: () => client.recordShareTrade.mutate(input),
              })
            }
          />
        )
      }
    </Loaded>
  );
}
