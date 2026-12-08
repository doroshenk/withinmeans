import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BillsPage } from './BillsPage';
import { billsPageStub } from './billsPageStub';

describe('P4-09 Bills in a five-week month', () => {
  it('shows week 5, from Jan 25', async () => {
    render(
      <BillsPage
        client={{
          ...billsPageStub,
          billsPage: {
            query: () =>
              Promise.resolve({
                today: '2026-12-29',
                ym: '2027-01',
                status: 'open' as const,
                unlocked: false,
                toStart: null,
                bills: [
                  {
                    id: 'b1',
                    name: 'Late one',
                    categoryId: 'c',
                    dueDate: '2027-01-28',
                    estimateCents: 100,
                    actualCents: null,
                    paid: false,
                    kind: 'recurring' as const,
                    autopay: false,
                  },
                ],
                categories: [{ id: 'c', name: 'Home', colorIndex: 0 }],
                paychecks: [],
                otherIncome: [],
                cards: [],
                checkingMovedCents: 0,
                investmentIncomeCents: 0,
              }),
          },
        }}
      />,
    );
    await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());

    expect(screen.getByRole('button', { name: /Week 5/ })).toHaveTextContent('Jan 25 – 31');
  });
});
