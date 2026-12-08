import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { YearReviewPageData } from '@withinmeans/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RoleProvider } from '../permissions';
import { YearReviewPage } from './YearReviewPage';
import { yearReview2025, yearReview2026 } from './yearReviewFixture';

const download = vi.hoisted(() => vi.fn());
vi.mock('./yearReview/pdfFile', () => ({ downloadReviewPdf: download }));

function open(data: YearReviewPageData = yearReview2026, role: 'owner' | 'view' = 'owner') {
  render(
    <RoleProvider role={role}>
      <YearReviewPage client={{ yearReviewPage: { query: () => Promise.resolve(data) } }} />
    </RoleProvider>,
  );
  return userEvent.setup();
}

const button = () => screen.findByRole('button', { name: 'Download PDF' });

describe('P5-03 Download PDF', () => {
  beforeEach(() => {
    download.mockReset();
    download.mockResolvedValue(undefined);
  });

  it('builds the file from the review on screen, also for a view-only member', async () => {
    const user = open(yearReview2026, 'view');

    await user.click(await button());

    await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(download.mock.calls[0]?.[0]).toMatchObject({
      title: 'Your 2026 in review',
      watermark: 'Preview',
    });
  });

  it('cannot be clicked twice while the file is being built', async () => {
    let done = () => {};
    download.mockReturnValue(new Promise<void>((resolve) => (done = resolve)));
    const user = open();

    await user.click(await button());

    expect(screen.getByRole('button', { name: 'Preparing PDF…' })).toBeDisabled();
    done();
    expect(await button()).toBeEnabled();
  });

  it('says when the file could not be built, and lets it be tried again', async () => {
    download.mockRejectedValueOnce(new Error('no'));
    const user = open();

    await user.click(await button());

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(await button());
    await vi.waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('is not offered when there is nothing to review', async () => {
    open(yearReview2025);

    await screen.findByRole('heading', { name: 'Nothing to review for 2025.' });
    expect(screen.queryByRole('button', { name: 'Download PDF' })).not.toBeInTheDocument();
  });
});
