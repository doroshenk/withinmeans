import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('P6-04: at 390px, a move is checked off on the Money moves screen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // F-02: the moves live on Weekly allocation.
  await page.goto('/income.html?weekly');

  await page.getByRole('button', { name: /^This week’s money moves/ }).click({ timeout: 10_000 });
  const left = page.getByRole('region', { name: 'Left to move this week' });
  await expect(left).toContainText('$273.05');
  await page.screenshot({ path: 'test-results/phone-money-moves.png', fullPage: true });

  expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(390);
  for (const name of [
    'Close',
    'Moved a different amount: Checking',
    'Use: Reinvest · monthly payers, week 3',
  ]) {
    const size = await page.getByRole('button', { name }).boundingBox();
    expect(size?.height, name).toBeGreaterThanOrEqual(44);
  }

  // The checkbox's label is its touch target.
  const savings = page.getByRole('checkbox', { name: 'Done: Long-term savings, week 3' });
  const target = await savings.locator('..').boundingBox();
  expect(target?.height).toBeGreaterThanOrEqual(44);
  expect(target?.width).toBeGreaterThanOrEqual(44);
  await savings.click();
  await expect(left).toContainText('1 of 4 done · $71.76 moved');

  await page.getByRole('button', { name: 'Moved a different amount: Checking' }).click();
  await page.screenshot({ path: 'test-results/phone-money-moves-amount.png', fullPage: true });
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(390);
  expect(errors).toEqual([]);
});
