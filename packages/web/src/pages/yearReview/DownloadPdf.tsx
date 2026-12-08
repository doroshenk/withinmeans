import type { YearReviewPageData } from '@withinmeans/domain';
import { useState } from 'react';
import { GENERIC_ERROR } from '../../auth/errors';
import { pdfContent } from './pdfContent';

/** Spec §5.12 "Download PDF": the whole review, built in the browser (ADR 0012). */
export function DownloadPdf({ data, disabled }: { data: YearReviewPageData; disabled: boolean }) {
  const [state, setState] = useState<'idle' | 'building' | 'failed'>('idle');
  const download = async () => {
    setState('building');
    try {
      // The PDF library is large, so it is fetched only when asked for.
      const { downloadReviewPdf } = await import('./pdfFile');
      await downloadReviewPdf(pdfContent(data));
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  return (
    <>
      <button
        type="button"
        className="button button-quiet"
        disabled={disabled || state === 'building'}
        onClick={() => void download()}
      >
        {state === 'building' ? 'Preparing PDF…' : 'Download PDF'}
      </button>
      {state === 'failed' && <p role="alert">{GENERIC_ERROR}</p>}
    </>
  );
}
