import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

test('P5-03: clicking Download PDF gives a file with the year and "Preview" for the current year', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // The harness shows 2026 as of Nov 18, 2026: the current year.
  await page.goto('/year-review.html');

  const download = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Download PDF' }).click({ timeout: 10_000 });
  const file = await download;

  expect(file.suggestedFilename()).toBe('within-means-2026-review-preview.pdf');
  const task = getDocument({ data: new Uint8Array(await readFile(await file.path())) });
  const pdf = await task.promise;
  const words: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const text = await (await pdf.getPage(n)).getTextContent();
    words.push(...text.items.flatMap((item) => ('str' in item ? [item.str] : [])));
  }
  await task.destroy();
  expect(words.join(' ')).toContain('Your 2026 in review');
  expect(words).toContain('Preview');
  expect(errors).toEqual([]);
});
