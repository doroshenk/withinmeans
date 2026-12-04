import {
  defaultGridWeek,
  dividendWeekGrid,
  dollarText,
  formatMonthDay,
  formatShortDate,
  shiftWeeks,
  type IncomeData,
} from '@withinmeans/domain';
import { useState } from 'react';
import { positiveCents } from './amounts';
import { Field } from './Field';
import type { DividendWeekInput } from './types';

interface GridProps {
  data: IncomeData;
  ticker: string;
  saving: boolean;
  onProblem: (problem: string | null) => void;
  onSave: (input: DividendWeekInput) => void;
}

/** A daily payer's calendar Monday–Friday: saving replaces what is on those days. */
export function WeekGrid(props: GridProps) {
  const [weekOf, setWeekOf] = useState(() => defaultGridWeek(props.data));
  const saved = dividendWeekGrid(props.data.payments, props.ticker, weekOf)
    .map((d) => `${d.date}:${d.amountCents}`)
    .join();
  return (
    <>
      <div className="grid-nav">
        <button
          type="button"
          className="link-button"
          onClick={() => setWeekOf(shiftWeeks(weekOf, -1))}
        >
          Previous week
        </button>
        <span>{`Week of ${formatMonthDay(weekOf)}`}</span>
        <button
          type="button"
          className="link-button"
          onClick={() => setWeekOf(shiftWeeks(weekOf, 1))}
        >
          Next week
        </button>
      </div>
      {/* New boxes for another week or newly saved amounts, so they show what is saved. */}
      <GridForm key={saved} {...props} weekOf={weekOf} />
    </>
  );
}

function GridForm({
  data,
  ticker,
  saving,
  onProblem,
  onSave,
  weekOf,
}: GridProps & { weekOf: string }) {
  const days = dividendWeekGrid(data.payments, ticker, weekOf);
  const [texts, setTexts] = useState(() =>
    days.map((d) => (d.amountCents === null ? '' : dollarText(d.amountCents))),
  );

  const submit = () => {
    const amounts = texts.map((text) => (text.trim() === '' ? null : positiveCents(text)));
    const good = amounts.filter((amount) => amount !== undefined);
    if (good.length !== amounts.length) {
      onProblem('Enter each amount as dollars, like 4.10, or leave the day blank.');
      return;
    }
    onProblem(null);
    onSave({ ticker, weekOf, amounts: good });
  };

  return (
    <form
      className="week-grid"
      aria-label={`${ticker} week of ${formatMonthDay(weekOf)}`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="week-days">
        {days.map((day, index) => (
          <Field
            key={day.date}
            label={`${ticker} ${formatShortDate(day.date)}`}
            inputMode="decimal"
            disabled={day.date > data.today}
            value={texts[index] ?? ''}
            onValue={(value) => setTexts((now) => now.map((t, i) => (i === index ? value : t)))}
          />
        ))}
      </div>
      <p className="help">Leave a day blank if nothing paid. Saving replaces this week’s days.</p>
      <button type="submit" className="button" disabled={saving}>
        Save week
      </button>
    </form>
  );
}
