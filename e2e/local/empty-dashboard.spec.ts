import { expect, test } from '@playwright/test';

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`P6-06: at ${width}px, a first month shows the empty state and checklist`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width, height });
    await page.goto('/home.html?first');

    const list = page.getByRole('region', { name: 'Your first month' });
    await expect(list).toContainText('1 of 5 done', { timeout: 10_000 });
    await expect(page.getByRole('region', { name: 'What you’ll see here' })).toContainText('$0.00');
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
    if (width === 390) {
      for (const name of ['Review →', 'Paychecks →', 'Add holdings →']) {
        const size = await list.getByRole('button', { name }).boundingBox();
        expect(size?.height, name).toBeGreaterThanOrEqual(44);
      }
    }
    await page.screenshot({ path: `test-results/empty-dashboard-${width}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}
