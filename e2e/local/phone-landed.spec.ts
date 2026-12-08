import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('P6-02: at 390px, a paycheck is marked received from a bottom sheet and undone', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/paychecks.html');

  const landed = page.getByRole('button', { name: /^It landed — mark received/ });
  await landed.click({ timeout: 10_000 });

  const sheet = page.getByRole('dialog', { name: 'Main job · Nov 20' });
  // A bottom sheet: full width, ending at the bottom of the screen.
  const box = await sheet.boundingBox();
  expect(box?.x).toBe(0);
  expect(box?.width).toBe(390);
  expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(844);

  await sheet.getByRole('textbox', { name: 'Amount that landed' }).fill('3248.60');
  for (const name of ['Close', 'Fri, Nov 20', 'Another date', 'Mark received']) {
    const size = await sheet.getByRole('button', { name }).boundingBox();
    expect(size?.height, name).toBeGreaterThanOrEqual(44);
  }
  await sheet.getByRole('button', { name: 'Mark received' }).click();

  await expect(sheet).toContainText('+$23.60 vs expected');
  await sheet.getByRole('button', { name: 'Undo' }).click();
  await expect(sheet).toBeHidden();
  await expect(landed).toBeVisible();
  expect(errors).toEqual([]);
});
