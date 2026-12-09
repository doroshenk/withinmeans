import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

/** Opens a sheet and checks it sits at the bottom of the screen, full width, with nothing cut off. */
async function openSheet(page: Page, opener: string, name: string) {
  await page.getByRole('button', { name: opener, exact: true }).click({ timeout: 10_000 });
  const sheet = page.getByRole('dialog', { name });
  const box = await sheet.boundingBox();
  expect(box?.x).toBe(0);
  expect(box?.width).toBe(390);
  expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(844);
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(390);
  const close = await sheet.getByRole('button', { name: 'Close' }).boundingBox();
  expect(close?.height).toBeGreaterThanOrEqual(44);
  expect(close?.width).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: `test-results/sheet-${name}.png` });
  return sheet;
}

test('P6-05: at 390px, forms open as bottom sheets with number keypads', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/paychecks.html');

  const income = await openSheet(page, '+ Log one-time income', 'Add one-time income');
  await expect(income.getByRole('textbox', { name: 'Amount' })).toHaveAttribute(
    'inputmode',
    'decimal',
  );
  await page.keyboard.press('Escape');
  await expect(income).toBeHidden();

  await openSheet(page, 'Set up a paycheck', 'Set up a paycheck');
  await page.keyboard.press('Escape');

  await page.goto('/income.html');
  const week = await openSheet(page, '+ Edit STRC’s week', 'STRC’s week');
  await week.getByRole('button', { name: 'Close' }).click();
  await expect(week).toBeHidden();
  expect(errors).toEqual([]);
});
