import type { PdfContent } from './pdfContent';

/** Builds the PDF and hands it to the viewer to save. */
export function downloadReviewPdf(_content: PdfContent): Promise<void> {
  throw new Error('not implemented');
}
