import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PageBoundary } from './PageBoundary';

function Broken(): never {
  throw new Error('Failed to fetch dynamically imported module');
}

describe('H-15: PageBoundary', () => {
  it('H-15: shows the page when it loads', () => {
    render(
      <PageBoundary>
        <h1>Accounts</h1>
      </PageBoundary>,
    );
    expect(screen.getByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
  });

  it('H-15: reloads the site from the failure message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    render(
      <PageBoundary reload={reload}>
        <Broken />
      </PageBoundary>,
    );

    await userEvent.setup().click(screen.getByRole('button', { name: 'Reload' }));

    expect(reload).toHaveBeenCalledOnce();
  });
});
