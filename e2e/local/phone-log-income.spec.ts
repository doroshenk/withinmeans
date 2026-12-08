import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('P6-03: at 390px, a daily payment is logged from the Log income screen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/income.html');

  await page.getByRole('button', { name: '+ Log income' }).click({ timeout: 10_000 });
  await page.getByRole('button', { name: 'STRC', exact: true }).click();

  // The five days share one row, and nothing runs off the side.
  const days = page.getByRole('button', { name: /^(Mon|Tue|Wed|Thu|Fri) \d+/ });
  const boxes = await Promise.all((await days.all()).map((day) => day.boundingBox()));
  expect(boxes).toHaveLength(5);
  expect(new Set(boxes.map((b) => b?.y)).size).toBe(1);
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(390);

  for (const name of ['Close', 'Wed 18 Add', 'Same as Tue · $4.16', 'Previous week', 'Save']) {
    const size = await page.getByRole('button', { name }).boundingBox();
    expect(size?.height, name).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole('button', { name: 'Same as Tue · $4.16' }).click();
  await expect(page.getByRole('region', { name: /^How it splits/ })).toContainText('$3.12');
  await page.screenshot({ path: 'test-results/phone-log-income.png', fullPage: true });

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toHaveText('Logged $4.16 from STRC.');
  await expect(page.getByRole('button', { name: 'Wed 18 $4.16' })).toBeVisible();
  expect(errors).toEqual([]);
});
