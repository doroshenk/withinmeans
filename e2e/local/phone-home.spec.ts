import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('P6-01: at 390px, Home shows the verdict and This week actions work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/home.html');

  const verdict = page.getByRole('region', { name: 'Month verdict' });
  await expect(verdict).toContainText('On track — 76% of your spending money is spent', {
    timeout: 10_000,
  });
  await expect(verdict).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('region', { name: 'Checking forecast' })).toBeInViewport();

  const forecastLink = page.getByRole('link', { name: 'See forecast →' });
  expect((await forecastLink.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  // Nothing scrolls sideways.
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
    390,
  );

  const week = page.getByRole('region', { name: 'This week' });
  const paid = week.getByRole('button', { name: 'Mark Water & sewer paid' });
  expect((await paid.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await paid.click();
  await expect(week).not.toContainText('Water & sewer');

  await week.getByRole('button', { name: 'Mark Paycheck · Main job received' }).click();
  await week.getByRole('button', { name: 'Confirm received' }).click();
  await expect(week).not.toContainText('Paycheck · Main job');
  expect(errors).toEqual([]);
});
