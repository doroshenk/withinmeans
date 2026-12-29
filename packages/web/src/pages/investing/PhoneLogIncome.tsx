import {
  payingTickers,
  defaultLogDay,
  dividendDateError,
  type DividendIncomeType,
  dollarText,
  formatMoney,
  formatMonthDay,
  formatShortDate,
  tickerError,
  type IncomeData,
  type IncomeType,
  logSplitPreview,
  logWeek,
  logWeekStart,
  newPaymentDate,
  normalizeTicker,
  OPTION_KINDS,
  type OptionKind,
  optionTermsError,
  recentOptionTickers,
  sameAsChoices,
  shiftWeeks,
  TICKER_MAX_LENGTH,
} from '@withinmeans/domain';
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { contractCount, positiveCents } from './amounts';
import { Field } from './Field';
import { Messages } from './Messages';
import type { TabProps } from './OptionsTab';
import { TRADE_PROBLEMS } from './tradeProblems';
import { useAct, type Act } from './useAct';

const TABS = [
  { id: 'options', label: 'Options' },
  { id: 'weekly', label: 'Weekly/daily' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'quarterly', label: 'Quarterly' },
] as const;

const NO_AMOUNT = 'Enter the amount paid.';

/** Spec §6.15 (3), design/Phone.png: the phone's "Log income" screen. */
export function PhoneLogIncome({
  data,
  client,
  reload,
  tab,
  onTab,
  onAccounts,
  onClose,
}: Omit<TabProps, 'changeable'> & {
  tab: IncomeType;
  onTab: (tab: IncomeType) => void;
  onAccounts: () => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const shared = { data, client, reload };

  return (
    <main className="page log-income">
      <header className="log-head">
        <h1 ref={heading} tabIndex={-1}>
          Log income
        </h1>
        <button type="button" className="log-close" aria-label="Close" onClick={onClose}>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div className="segmented log-tabs" role="tablist" aria-label="Kind of income">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === tab}
            onClick={() => onTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === 'options' ? (
          <LogPremium {...shared} />
        ) : (
          <LogDividend key={tab} {...shared} type={tab} onAccounts={onAccounts} />
        )}
      </div>
    </main>
  );
}

type FormProps = Pick<TabProps, 'data' | 'client' | 'reload'>;

function LogDividend({
  data,
  client,
  reload,
  type,
  onAccounts,
}: FormProps & { type: DividendIncomeType; onAccounts: () => void }) {
  const acting = useAct(reload);
  const payers = payingTickers(data, type);
  const [chosen, setChosen] = useState('');
  const ticker = payers.includes(chosen) ? chosen : payers[0];

  if (ticker === undefined) {
    return (
      <div className="log-form">
        <p className="help">No tickers that pay this way yet.</p>
        <button type="button" className="button button-quiet" onClick={onAccounts}>
          Add a ticker on Accounts
        </button>
      </div>
    );
  }

  const daily = data.holdings.some((h) => h.ticker === ticker && h.payFrequency === 'daily');
  const Entry = daily ? DailyEntry : DatedEntry;
  return (
    <div className="log-form">
      <TickerChips
        tickers={payers}
        chosen={ticker}
        onChoose={(next) => {
          acting.setProblem(null);
          setChosen(next);
        }}
      />
      <Messages problem={acting.problem} notice={acting.notice} />
      <Entry key={ticker} data={data} client={client} ticker={ticker} type={type} acting={acting} />
    </div>
  );
}

type EntryProps = Pick<TabProps, 'data' | 'client'> & {
  ticker: string;
  type: DividendIncomeType;
  acting: Act;
};

const logged = (cents: number, ticker: string) => `Logged ${formatMoney(cents)} from ${ticker}.`;

/** A daily payer: pick the day of the week, then its amount. */
function DailyEntry({ data, client, ticker, type, acting }: EntryProps) {
  const id = useId();
  const [weekOf, setWeekOf] = useState(() => logWeekStart(data));
  const [chosen, setChosen] = useState(() => defaultLogDay(logWeekStart(data), data.today));
  /** What has been typed; null shows what is saved for the day. */
  const [typed, setTyped] = useState<string | null>(null);
  const { days, soFarCents } = logWeek(data.payments, ticker, weekOf, data.today);
  const savedCents = days.find((day) => day.date === chosen)?.amountCents ?? null;
  const text = typed ?? (savedCents === null ? '' : dollarText(savedCents));
  const nextWeek = shiftWeeks(weekOf, 1);

  const show = (date: string) => {
    acting.setProblem(null);
    setChosen(date);
    setTyped(null);
  };
  const showWeek = (monday: string) => {
    setWeekOf(monday);
    show(defaultLogDay(monday, data.today));
  };

  const save = async () => {
    const amountCents = positiveCents(text);
    if (amountCents === undefined) return acting.setProblem(NO_AMOUNT);
    if (amountCents === savedCents) {
      return acting.setProblem(`That day already shows ${formatMoney(amountCents)}.`);
    }
    // An empty day gets a payment; a day that has one is replaced, as on the desktop's grid.
    const replace = async () => {
      // Saving a week rewrites all five days, so the other four are read again first: someone
      // else may have logged one since this screen loaded.
      const now = await client.incomePage.query({ ym: data.ym });
      const week = logWeek(now.payments, ticker, weekOf, data.today);
      const amounts = week.days.map((d) => (d.date === chosen ? amountCents : d.amountCents));
      await client.saveDividendWeek.mutate({ ticker, weekOf, amounts });
    };
    const saved = await (savedCents === null
      ? acting.act(
          () => client.logDividend.mutate({ ticker, date: chosen, amountCents }),
          logged(amountCents, ticker),
        )
      : acting.act(replace, `Saved ${ticker}’s ${formatShortDate(chosen)}.`));
    // Unless something else was typed while this saved.
    if (saved) setTyped((current) => (current === typed ? null : current));
  };

  return (
    <SaveForm saving={acting.saving} onSave={() => void save()}>
      <div className="log-week" role="group" aria-labelledby={`${id}-week`}>
        <div className="log-week-head">
          <strong id={`${id}-week`}>{`${ticker} · week of ${formatMonthDay(weekOf)}`}</strong>
          <span>{`${formatMoney(soFarCents)} so far`}</span>
        </div>
        <div className="log-days">
          {days.map((day) => (
            <button
              key={day.date}
              type="button"
              className="log-day"
              aria-pressed={day.date === chosen}
              disabled={day.future}
              onClick={() => show(day.date)}
            >
              <span>{day.label}</span>{' '}
              <strong>
                {day.amountCents !== null ? formatMoney(day.amountCents) : day.future ? '—' : 'Add'}
              </strong>
            </button>
          ))}
        </div>
        <div className="log-week-nav">
          <button
            type="button"
            className="link-button"
            onClick={() => showWeek(shiftWeeks(weekOf, -1))}
          >
            Previous week
          </button>
          <button
            type="button"
            className="link-button"
            disabled={nextWeek > data.today}
            onClick={() => showWeek(nextWeek)}
          >
            Next week
          </button>
        </div>
      </div>
      <BigAmount
        label={`${ticker} paid on ${formatShortDate(chosen)}`}
        value={text}
        onValue={setTyped}
      />
      <div className="log-same">
        {sameAsChoices(days, chosen).map((choice) => (
          <button
            key={choice.weekday}
            type="button"
            className="log-chip"
            onClick={() => setTyped(dollarText(choice.amountCents))}
          >
            {`Same as ${choice.weekday} · ${formatMoney(choice.amountCents)}`}
          </button>
        ))}
      </div>
      <Preview data={data} date={chosen} type={type} text={text} />
    </SaveForm>
  );
}

/** Any other payer: the date it paid, and the amount. */
function DatedEntry({ data, client, ticker, type, acting }: EntryProps) {
  const [date, setDate] = useState(() => newPaymentDate(data));
  const [amount, setAmount] = useState('');

  const save = async () => {
    const amountCents = positiveCents(amount);
    const problem =
      (date === '' ? 'Pick the date it paid.' : dividendDateError(date, data.today)) ??
      (amountCents === undefined ? NO_AMOUNT : undefined);
    acting.setProblem(problem ?? null);
    if (problem !== undefined || amountCents === undefined) return;
    const change = () => client.logDividend.mutate({ ticker, date, amountCents });
    if (!(await acting.act(change, logged(amountCents, ticker)))) return;
    setAmount((current) => (current === amount ? '' : current));
  };

  return (
    <SaveForm saving={acting.saving} onSave={() => void save()}>
      <Field label="Paid on" type="date" max={data.today} value={date} onValue={setDate} />
      <BigAmount label={`${ticker} amount paid`} value={amount} onValue={setAmount} />
      <Preview data={data} date={date} type={type} text={amount} />
    </SaveForm>
  );
}

/** Options: the premium first, then strike and expiration. */
function LogPremium({ data, client, reload }: FormProps) {
  const { act, saving, problem, setProblem, notice } = useAct(reload);
  const recent = recentOptionTickers(data.trades);
  const [chosen, setChosen] = useState<string | null>(null);
  /** A ticker not among the chips; null while a chip is chosen. */
  const [other, setOther] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState(data.today);
  const [premium, setPremium] = useState('');
  const [terms, setTerms] = useState(false);
  const [kind, setKind] = useState<OptionKind>('put');
  const [strike, setStrike] = useState('');
  const [expiration, setExpiration] = useState('');
  const [contracts, setContracts] = useState('1');
  const typing = other !== null || recent.length === 0;
  const raw = typing ? (other ?? '') : (chosen ?? recent[0] ?? '');
  const ticker = normalizeTicker(raw);
  const summary = useRef<HTMLParagraphElement>(null);
  const premiumBox = useRef<HTMLInputElement>(null);
  const shownTerms = useRef(terms);
  useEffect(() => {
    if (shownTerms.current === terms) return;
    shownTerms.current = terms;
    (terms ? summary : premiumBox).current?.focus();
  }, [terms]);

  const next = () => {
    const wrong =
      tickerError(raw) ??
      (openDate === '' ? TRADE_PROBLEMS.openDate : undefined) ??
      (positiveCents(premium) === undefined ? TRADE_PROBLEMS.premium : undefined);
    setProblem(wrong ?? null);
    if (wrong === undefined) setTerms(true);
  };

  const save = async () => {
    const strikeCents = positiveCents(strike);
    const premiumCents = positiveCents(premium);
    const count = contractCount(contracts);
    const wrong =
      (strikeCents === undefined ? TRADE_PROBLEMS.strike : undefined) ??
      (expiration === '' ? TRADE_PROBLEMS.expiration : undefined) ??
      (count === undefined ? TRADE_PROBLEMS.contracts : undefined) ??
      optionTermsError({ openDate, expiration });
    setProblem(wrong ?? null);
    if (wrong !== undefined || !ticker || !strikeCents || !premiumCents || !count) return;
    const saved = await act(
      () =>
        client.logOptionTrade.mutate({
          ticker,
          kind,
          strikeCents,
          expiration,
          contracts: count,
          openDate,
          premiumCents,
        }),
      logged(premiumCents, ticker),
    );
    if (!saved) return;
    setPremium('');
    setStrike('');
    setExpiration('');
    setContracts('1');
    setTerms(false);
  };

  if (terms) {
    const premiumCents = positiveCents(premium) ?? 0;
    return (
      <div className="log-form">
        <Messages problem={problem} notice={notice} />
        <SaveForm label="Save trade" saving={saving} onSave={() => void save()}>
          <p
            ref={summary}
            tabIndex={-1}
            className="log-summary"
          >{`${ticker} · ${formatMoney(premiumCents)} · opened ${formatShortDate(openDate)}`}</p>
          <div className="segmented" role="group" aria-label="Put or call">
            {OPTION_KINDS.map((k) => (
              <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>
                {k === 'put' ? 'Put' : 'Call'}
              </button>
            ))}
          </div>
          <Field label="Strike" inputMode="decimal" value={strike} onValue={setStrike} />
          <Field label="Expiration" type="date" value={expiration} onValue={setExpiration} />
          <Field label="Contracts" inputMode="numeric" value={contracts} onValue={setContracts} />
          <button
            type="button"
            className="button button-quiet"
            onClick={() => {
              setProblem(null);
              setTerms(false);
            }}
          >
            Back
          </button>
        </SaveForm>
      </div>
    );
  }

  return (
    <div className="log-form">
      {recent.length > 0 && (
        <TickerChips
          tickers={recent}
          chosen={typing ? null : raw}
          onChoose={(t) => {
            setChosen(t);
            setOther(null);
          }}
          onOther={() => setOther('')}
        />
      )}
      <Messages problem={problem} notice={notice} />
      <SaveForm label="Next: strike and expiration" saving={saving} onSave={next}>
        {typing && (
          <Field
            label="Ticker"
            maxLength={TICKER_MAX_LENGTH}
            value={other ?? ''}
            onValue={setOther}
          />
        )}
        <Field label="Opened on" type="date" value={openDate} onValue={setOpenDate} />
        <BigAmount
          inputRef={premiumBox}
          label={ticker === undefined ? 'Premium collected' : `${ticker} premium collected`}
          value={premium}
          onValue={setPremium}
        />
        <Preview data={data} date={openDate} type="options" text={premium} />
      </SaveForm>
    </div>
  );
}

function TickerChips({
  tickers,
  chosen,
  onChoose,
  onOther,
}: {
  tickers: string[];
  chosen: string | null;
  onChoose: (ticker: string) => void;
  /** Adds an "Other" chip, for a ticker not listed. */
  onOther?: () => void;
}) {
  return (
    <div className="filter-chips log-tickers" role="group" aria-label="Ticker">
      {tickers.map((t) => (
        <button key={t} type="button" aria-pressed={t === chosen} onClick={() => onChoose(t)}>
          {t}
        </button>
      ))}
      {onOther && (
        <button type="button" aria-pressed={chosen === null} onClick={onOther}>
          Other
        </button>
      )}
    </div>
  );
}

function SaveForm({
  label = 'Save',
  saving,
  onSave,
  children,
}: {
  label?: string;
  saving: boolean;
  onSave: () => void;
  children: ReactNode;
}) {
  return (
    <form
      className="log-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      {children}
      <button type="submit" className="button" disabled={saving}>
        {label}
      </button>
    </form>
  );
}

function BigAmount({
  label,
  value,
  onValue,
  inputRef,
}: {
  label: string;
  value: string;
  onValue: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="sheet-amount">
        <span aria-hidden="true">$</span>
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={value}
          onChange={(e) => onValue(e.target.value)}
        />
      </div>
    </div>
  );
}

/** The live split: where what is typed would go, by the splits of the entry's month. */
function Preview({
  data,
  date,
  type,
  text,
}: {
  data: IncomeData;
  date: string;
  type: IncomeType;
  text: string;
}) {
  // A date field can be left empty.
  const preview =
    date === ''
      ? undefined
      : logSplitPreview({
          settings: data.settings,
          date,
          incomeType: type,
          amountCents: positiveCents(text) ?? 0,
        });
  if (preview === undefined) return null;
  return (
    <section className="log-preview" aria-label={preview.title}>
      <h2>{preview.title}</h2>
      <ul>
        {preview.rows.map((row) => (
          <li key={row.bucket}>
            <span>
              <span className={`dot bucket-${row.bucket}`} aria-hidden="true" />
              {row.label}
            </span>
            <strong>{formatMoney(row.amountCents)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
