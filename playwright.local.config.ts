import { defineConfig } from '@playwright/test';

/**
 * Browser tests that need no deployed stage and no sign-in: they build a harness page of the web app
 * and serve it on this machine. `pnpm e2e:local`; CI runs them on every PR.
 */
const vite = 'pnpm --filter @withinmeans/web exec vite';

export default defineConfig({
  testDir: 'e2e/local',
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5180', acceptDownloads: true },
  webServer: {
    command: `${vite} build --config harness/vite.config.ts && ${vite} preview --config harness/vite.config.ts`,
    url: 'http://localhost:5180/year-review.html',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
