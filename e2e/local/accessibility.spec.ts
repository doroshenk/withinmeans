import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * P6-07: every page, at both widths, is checked with axe (spec §7: contrast, names, focus) and, on a
 * phone, for touch targets of at least 44px. The pages come from the whole-app harness.
 */
const WIDTHS = [
  [1440, 900],
  [390, 844],
] as const;

type Step = (page: Page, phone: boolean) => Promise<void>;

const link =
  (name: string): Step =>
  async (page, phone) => {
    if (phone) {
      const tab = page.getByRole('navigation', { name: 'Tabs' });
      const direct = {
        Dashboard: 'Home',
        'Bills & cash flow': 'Bills',
        'Investment income': 'Income',
      };
      const tabName = direct[name as keyof typeof direct];
      if (tabName) await tab.getByRole('button', { name: tabName, exact: true }).click();
      else {
        await tab.getByRole('button', { name: 'More' }).click();
        await page
          .getByRole('menuitem', { name: name.replace('Paychecks & income', 'Paychecks') })
          .click();
      }
    } else {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    }
  };

/** Every page, and how to reach it from the dashboard. */
const PAGES: { name: string; url: string; go: Step; ready: string; once?: true }[] = [
  { name: 'Dashboard', url: '/app.html', go: async () => {}, ready: 'Hello Sam|Hi, Sam' },
  {
    name: 'Bills & cash flow',
    url: '/app.html',
    go: link('Bills & cash flow'),
    ready: 'Bills & cash flow',
  },
  {
    name: 'Recurring bills',
    url: '/app.html',
    go: link('Recurring bills'),
    ready: 'Recurring bills',
  },
  {
    name: 'Paychecks & income',
    url: '/app.html',
    go: link('Paychecks & income'),
    ready: 'Paychecks',
  },
  { name: 'Accounts', url: '/app.html', go: link('Accounts'), ready: 'Accounts' },
  {
    name: 'Investment income',
    url: '/app.html',
    go: link('Investment income'),
    ready: 'Investment income',
  },
  {
    // F-02. On a phone, More opens straight to the Money moves screen.
    name: 'Weekly allocation',
    url: '/app.html',
    go: link('Weekly allocation'),
    // Text only the page has: the sidebar card says "Nothing to move yet" and "Set your splits".
    ready: 'money moves, week by week|Left to move this week',
  },
  {
    name: 'Allocation settings',
    url: '/app.html',
    go: link('Allocation settings'),
    ready: 'Where your investment income goes',
  },
  {
    name: 'Start month',
    once: true,
    url: '/app.html',
    go: async (page) => {
      await page.getByRole('button', { name: 'Start December' }).first().click();
    },
    ready: 'Start December|Nothing to start yet',
  },
  {
    name: 'Year in review',
    url: '/app.html',
    go: async (page, phone) => {
      if (phone) await page.getByRole('button', { name: 'See the whole year' }).click();
      await page.getByRole('button', { name: 'Year in review' }).click();
    },
    ready: 'in review',
  },
  {
    // H-15: a page that loads on first open, like every page but the dashboard and sign-in.
    name: 'Setup wizard',
    once: true,
    url: '/app.html',
    go: async (page) => {
      await page.getByRole('button', { name: 'Start setting up' }).click();
    },
    ready: 'Pick your first month',
  },
  {
    // H-09 screen, loaded on first open (H-15).
    name: 'Two-step sign-in',
    once: true,
    url: '/app.html',
    go: async (page) => {
      await page.getByRole('button', { name: 'Two-step sign-in' }).click();
    },
    ready: 'Two-step sign-in is off',
  },
  {
    name: 'Sign in',
    once: true,
    url: '/app.html?signedout',
    go: async () => {},
    ready: 'Welcome back',
  },
  {
    name: 'Create account',
    once: true,
    url: '/app.html?signedout',
    go: async (page) => {
      await page.getByRole('button', { name: 'Create an account' }).click();
    },
    ready: 'managing the money',
  },
  {
    // H-01: signed in, email not yet confirmed.
    name: 'Check your email',
    url: '/app.html?unconfirmed',
    once: true,
    go: async () => {},
    ready: 'Check your email',
  },
  {
    name: 'Forgot password',
    once: true,
    url: '/app.html?signedout',
    go: async (page) => {
      await page.getByRole('button', { name: 'Forgot password?' }).click();
    },
    ready: 'Reset your password',
  },
];

for (const [width, height] of WIDTHS) {
  for (const { name, url, go, ready, once } of PAGES) {
    for (const variant of once ? [''] : ['', '&empty']) {
      const label = `${name}${variant ? ' (empty)' : ''} at ${width}px`;
      const target = variant && url.includes('?') ? url + variant : variant ? `${url}?empty` : url;

      test(`P6-07: axe finds nothing serious or critical on ${label}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto(target);
        await go(page, width < 768);
        await expect(page.getByText(new RegExp(ready, 'i')).first()).toBeVisible({
          timeout: 10_000,
        });
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(
          serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
        ).toEqual([]);
      });

      if (width < 768) {
        test(`P6-07: every control is at least 44px on ${label}`, async ({ page }) => {
          await page.setViewportSize({ width, height });
          await page.goto(target);
          await go(page, true);
          await expect(page.getByText(new RegExp(ready, 'i')).first()).toBeVisible({
            timeout: 10_000,
          });
          // The page's own DOM, so written as a script: this folder's TypeScript has no DOM types.
          const small = (await page.evaluate(`(() => {
            const controls = document.querySelectorAll(
              'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=menuitem], [role=switch]',
            );
            const found = [];
            for (const el of controls) {
              const box = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') continue;
              // A link inside a sentence is as tall as the text (WCAG's "inline" exception).
              if (el.tagName === 'A' && style.display === 'inline') continue;
              if (
                el instanceof HTMLInputElement &&
                (el.type === 'checkbox' || el.type === 'radio')
              ) {
                // The label around it is the target.
                const label = el.closest('label')?.getBoundingClientRect();
                if (label && label.height >= 44) continue;
              }
              if (box.height < 43.5)
                found.push(
                  \`\${el.tagName.toLowerCase()} "\${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}" \${Math.round(box.width)}x\${Math.round(box.height)}\`,
                );
            }
            return found;
          })()`)) as string[];
          expect(small).toEqual([]);
        });
      }
    }
  }
}

for (const [width, height] of WIDTHS) {
  test(`P6-07: axe finds nothing serious or critical in the Quick Add dialog at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/app.html');
    await page.getByRole('button', { name: width < 768 ? 'Add' : '+ Add', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    ).toEqual([]);
  });
}
