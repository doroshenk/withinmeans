import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DashboardData, ForecastData } from '@withinmeans/domain';
import { describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage';
import { dashboard2026, dashboard2027 } from './dashboardFixture';
import { noForecast, seededForecast } from './forecastStub';
import { weekStub } from './weekStub';

function open(forecast: () => Promise<ForecastData> = () => Promise.resolve(seededForecast)) {
  const onNavigate = vi.fn();
  const query = (input: { year?: number }): Promise<DashboardData> =>
    Promise.resolve(
      input.year === undefined || input.year === 2026
        ? dashboard2026
        : { ...dashboard2027, year: input.year },
    );
  render(
    <DashboardPage
      client={{ ...weekStub, dashboardPage: { query }, forecastPage: { query: forecast } }}
      onNavigate={onNavigate}
    />,
  );
  return { onNavigate, user: userEvent.setup() };
}

const loaded = () => screen.findByRole('heading', { level: 1, name: 'Your 2026 at a glance' });
const line = () => screen.findByRole('region', { name: 'Checking forecast' });

describe('P4-04 the forecast line on the dashboard (spec §6.1)', () => {
  it('says whether checking covers the week', async () => {
    open();

    expect(await line()).toHaveTextContent(
      'Checking covers the weekLowest $1,072.12 today · $72.12 above your $1,000 cushion',
    );
  });

  it('links to the forecast on Accounts', async () => {
    const { onNavigate, user } = open();

    await user.click(within(await line()).getByRole('link', { name: 'See forecast →' }));

    expect(onNavigate).toHaveBeenCalledWith('accounts');
  });

  it('is only shown for the current year', async () => {
    const { user } = open();
    await line();

    await user.click(screen.getByRole('button', { name: '2025' }));

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Checking forecast' })).not.toBeInTheDocument(),
    );
  });

  it.each([
    ['there is no checking balance', () => Promise.resolve(noForecast)],
    ['it cannot be loaded', () => Promise.reject(new Error('no'))],
  ])('is left out when %s', async (_, forecast) => {
    open(forecast);
    await loaded();

    expect(screen.queryByRole('region', { name: 'Checking forecast' })).not.toBeInTheDocument();
  });
});
