import sans400 from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff?url';
import sans700 from '@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff?url';
import serif600 from '@fontsource/fraunces/files/fraunces-latin-600-normal.woff?url';
import { saveFile } from '../../saveFile';
import type { PdfContent } from './pdfContent';
import { renderReviewPdf } from './pdfDocument';

/**
 * Builds the PDF and hands it to the viewer to save. Loaded only when Download PDF is clicked: the
 * PDF library is large. The fonts are the app's, as .woff (the library cannot read .woff2).
 */
export async function downloadReviewPdf(content: PdfContent): Promise<void> {
  saveFile(content.fileName, await renderReviewPdf(content, { sans400, sans700, serif600 }));
}
