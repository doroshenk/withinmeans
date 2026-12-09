import { formatMoney, monthOfDate, yearReview, type YearReviewPageData } from '@withinmeans/domain';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GENERIC_ERROR } from '../auth/errors';
import type { Route } from '../shell/Shell';
import { Balances, NextYear, Spending } from './yearReview/Closing';
import { Covered, Investment } from './yearReview/Investing';
import { Highlights, KeptChart, Totals, Verdict } from './yearReview/Summary';
import { DownloadPdf } from './yearReview/DownloadPdf';
import type { YearReviewClient } from './yearReview/types';
import { EmptyPreview } from './EmptyPreview';

export interface YearReviewPageProps {
  client: YearReviewClient;
  /** A link asked for another page. */
  onNavigate?: (route: Route) => void;
  /** Open on the year before this one. */
  previous?: boolean;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; data: YearReviewPageData; pending: boolean };

/** Spec §6.11: the Year in review. */
export function YearReviewPage({
  client,
  onNavigate = () => {},
  previous = false,
}: YearReviewPageProps) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  /** Counts the loads, so that only the latest one's answer is shown. */
  const latest = useRef(0);

  const fetchYear = useCallback(
    (year: number | undefined) => {
      const mine = ++latest.current;
      setLoad((now) => (now.kind === 'ready' ? { ...now, pending: true } : { kind: 'loading' }));
      client.yearReviewPage.query(year === undefined ? {} : { year }).then(
        (data) => mine === latest.current && setLoad({ kind: 'ready', data, pending: false }),
        () => mine === latest.current && setLoad({ kind: 'error' }),
      );
    },
    [client],
  );

  useEffect(() => {
    if (!previous) return fetchYear(undefined);
    // Which year is last is the household's to say, so this year is asked first.
    const mine = ++latest.current;
    client.yearReviewPage.query({}).then(
      (data) =>
        mine === latest.current && fetchYear(Number(monthOfDate(data.today).slice(0, 4)) - 1),
      () => mine === latest.current && setLoad({ kind: 'error' }),
    );
  }, [client, fetchYear, previous]);

  const data = load.kind === 'ready' ? load.data : undefined;
  const review = useMemo(() => (data === undefined ? undefined : yearReview(data)), [data]);

  if (load.kind === 'loading') return <p role="status">Loading…</p>;
  if (load.kind === 'error' || data === undefined || review === undefined) {
    return <p role="alert">{GENERIC_ERROR}</p>;
  }
  const current = Number(monthOfDate(data.today).slice(0, 4));
  return (
    <div className="review" aria-busy={load.pending}>
      <header className="page-head">
        <div>
          <button type="button" className="link" onClick={() => onNavigate('dashboard')}>
            ← Back to dashboard
          </button>
          <h1>{`Your ${review.year} in review`}</h1>
          {review.previewText !== null && <p className="review-preview">{review.previewText}</p>}
        </div>
        <div className="review-actions">
          <div className="seg" role="group" aria-label="Year">
            {[current - 1, current].map((year) => (
              <button
                key={year}
                type="button"
                aria-pressed={year === review.year}
                className={year === review.year ? 'seg-on' : undefined}
                onClick={() => year !== review.year && fetchYear(year)}
              >
                {year}
              </button>
            ))}
          </div>
          {/* A new year is a new button: an old failure is not carried over. */}
          {!review.empty && <DownloadPdf key={review.year} data={data} disabled={load.pending} />}
        </div>
      </header>
      {review.empty ? (
        <>
          <section className="card empty-main" aria-label="Nothing to review">
            <span className="empty-icon" aria-hidden="true">
              ★
            </span>
            <h2>{`Nothing to review for ${review.year}.`}</h2>
            <p className="help">The review fills in once the year has a started month.</p>
            <div className="form-actions">
              <button type="button" className="button" onClick={() => onNavigate('dashboard')}>
                Go to the dashboard
              </button>
            </div>
          </section>
          <EmptyPreview
            tiles={['Money in', 'Money out', 'Kept', 'Investment income'].map((label) => ({
              label,
              value: formatMoney(0),
            }))}
          />
        </>
      ) : (
        <>
          <Verdict review={review} />
          <Totals review={review} />
          {/* A new year starts at its own month. */}
          <KeptChart key={review.year} review={review} />
          <Highlights review={review} />
          <Investment review={review} />
          <Covered review={review} />
          <Spending review={review} />
          <Balances review={review} />
          <NextYear
            review={review}
            today={data.today}
            canStart={data.toStart?.to === `${review.year + 1}-01`}
            onNavigate={onNavigate}
          />
        </>
      )}
    </div>
  );
}
