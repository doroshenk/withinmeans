import { describe, expect, it, vi } from 'vitest';
import { saveFile } from '../../saveFile';
import { yearReview2026 } from '../yearReviewFixture';
import { pdfContent } from './pdfContent';
import { renderReviewPdf } from './pdfDocument';
import { downloadReviewPdf } from './pdfFile';

vi.mock('../../saveFile', () => ({ saveFile: vi.fn() }));
vi.mock('./pdfDocument', () => ({ renderReviewPdf: vi.fn() }));

describe('P5-03 downloading the PDF', () => {
  it("saves the rendered file under the year's name", async () => {
    const blob = new Blob(['%PDF']);
    vi.mocked(renderReviewPdf).mockResolvedValue(blob);
    const content = pdfContent(yearReview2026);

    await downloadReviewPdf(content);

    expect(renderReviewPdf).toHaveBeenCalledWith(content, expect.anything());
    expect(saveFile).toHaveBeenCalledWith('within-means-2026-review-preview.pdf', blob);
  });
});
