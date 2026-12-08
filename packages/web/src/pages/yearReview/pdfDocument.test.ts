// @vitest-environment node
import { createRequire } from 'node:module';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { yearReview2026 } from '../yearReviewFixture';
import { pdfContent, type PdfContent } from './pdfContent';
import { renderReviewPdf } from './pdfDocument';

const file = createRequire(import.meta.url);
const fonts = {
  sans400: file.resolve('@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff'),
  sans700: file.resolve('@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff'),
  serif600: file.resolve('@fontsource/fraunces/files/fraunces-latin-600-normal.woff'),
  sans400Ext: file.resolve('@fontsource/dm-sans/files/dm-sans-latin-ext-400-normal.woff'),
  sans700Ext: file.resolve('@fontsource/dm-sans/files/dm-sans-latin-ext-700-normal.woff'),
  serif600Ext: file.resolve('@fontsource/fraunces/files/fraunces-latin-ext-600-normal.woff'),
};

async function pagesOf(content: PdfContent): Promise<string[][]> {
  const blob = await renderReviewPdf(content, fonts);
  const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
  const pdf = await task.promise;
  const pages: string[][] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const text = await (await pdf.getPage(n)).getTextContent();
    pages.push(text.items.flatMap((item) => ('str' in item ? [item.str] : [])));
  }
  await task.destroy();
  return pages;
}

describe('P5-03 the PDF file (spec §5.12)', () => {
  it('writes every section and watermarks each page of a preview', async () => {
    const content = pdfContent(yearReview2026);

    const pages = await pagesOf(content);

    const all = pages.flat().join(' ');
    expect(all).toContain('Your 2026 in review');
    for (const section of content.sections) expect(all).toContain(section.title);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) expect(page).toContain('Preview');
  }, 30_000);

  it('writes names with letters outside the basic Latin set', async () => {
    const content = pdfContent({
      ...yearReview2026,
      balances: [{ name: 'Łukasz Čeština', startCents: 100, endCents: 200 }],
    });

    // A name set in two font files comes back in pieces.
    const all = (await pagesOf(content)).flat().join('');

    expect(all).toContain('Łukasz Čeština');
  }, 30_000);

  it('has no watermark on a finished year', async () => {
    const pages = await pagesOf({ ...pdfContent(yearReview2026), watermark: null });

    for (const page of pages) expect(page).not.toContain('Preview');
  }, 30_000);
});
