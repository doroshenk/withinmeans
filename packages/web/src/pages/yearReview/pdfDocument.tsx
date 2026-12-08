import type { PdfContent } from './pdfContent';

export interface PdfFonts {
  sans400: string;
  sans700: string;
  serif600: string;
}

/** The PDF's bytes. */
export function renderReviewPdf(_content: PdfContent, _fonts: PdfFonts): Promise<Blob> {
  throw new Error('not implemented');
}
