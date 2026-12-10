import { expect, test, type Page } from '@playwright/test';
import { contentSecurityPolicy } from '../../packages/infra/src/securityHeaders';

/**
 * H-02: the built app, served with the same Content-Security-Policy as CloudFront sends, breaks
 * none of it: every page of the whole-app harness, the signed-out screens and the PDF download.
 */
const CSP = contentSecurityPolicy('us-east-2');

async function underCsp(page: Page) {
  // Written as a script: this folder's TypeScript has no DOM types.
  await page.addInitScript(`
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.cspViolations.push(event.violatedDirective + ' ' + event.blockedURI);
    });
  `);
  await page.route('**/*.html*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': CSP },
    });
  });
}

const violations = (page: Page) => page.evaluate('window.cspViolations') as Promise<string[]>;

const PAGES = [
  'Bills & cash flow',
  'Paychecks & income',
  'Investment income',
  'Weekly allocation',
  'Recurring bills',
  'Accounts',
  'Allocation settings',
];

test('H-02: every page of the app keeps to the Content-Security-Policy', async ({ page }) => {
  await underCsp(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app.html');
  await expect(page.getByText(/Hello Sam/)).toBeVisible({ timeout: 10_000 });
  for (const name of PAGES) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    await expect(page.getByRole('main')).toBeVisible();
  }
  await page.getByRole('button', { name: '+ Add' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  expect(await violations(page)).toEqual([]);
});

test('H-02: the signed-out screens keep to it', async ({ page }) => {
  await underCsp(page);
  await page.goto('/app.html?signedout');
  await expect(page.getByText('Welcome back')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page.getByText('Reset your password').first()).toBeVisible();

  expect(await violations(page)).toEqual([]);
});

test('H-02: the Year in review PDF still downloads under it', async ({ page }) => {
  await underCsp(page);
  await page.goto('/year-review.html');

  const download = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Download PDF' }).click({ timeout: 10_000 });
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);

  expect(await violations(page)).toEqual([]);
});
