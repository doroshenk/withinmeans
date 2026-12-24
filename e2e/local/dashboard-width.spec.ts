import { expect, test, type Page } from '@playwright/test';

/**
 * The dashboard fills the content area like every other page (design/Main.png), instead of the
 * 640px column the first sign-in page used.
 */
const width = async (page: Page, selector: string): Promise<number> =>
  (await page.locator(selector).first().boundingBox())?.width ?? 0;

test('the dashboard at 1440px is as wide as the other pages', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app.html');
  await expect(page.getByText('Your 2026 at a glance')).toBeVisible();
  const dashboard = await width(page, '.dashboard');

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Accounts' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Accounts' })).toBeVisible();
  const accounts = await width(page, 'main.page');

  expect(accounts).toBeGreaterThan(1000);
  expect(dashboard).toBe(accounts);
});

test('the dashboard at 390px fills the phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app.html');
  await expect(page.locator('.dashboard')).toBeVisible();

  const main = await width(page, '.shell-main');
  const dashboard = await width(page, '.dashboard');
  // The shell pads the page on a phone; the dashboard takes the rest.
  expect(dashboard).toBeGreaterThan(main - 48);
});
