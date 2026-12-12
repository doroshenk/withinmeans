import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';

const WEB = fileURLToPath(new URL('../../packages/web/', import.meta.url));

/**
 * H-15: the chunk every visitor downloads first. Pages other than the dashboard and sign-in load
 * when opened (React.lazy in App.tsx). The first split took it from 248.5 kB to 121.2 kB gzipped;
 * the budget leaves about 10% for growth. Raise it only on purpose, with the reason in the PR.
 */
const MAIN_CHUNK_BUDGET_GZIP_BYTES = 135_000;

describe('H-15: first-load size', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'wm-web-build-'));
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  it(`H-15: the main chunk is at most ${MAIN_CHUNK_BUDGET_GZIP_BYTES / 1000} kB gzipped`, async () => {
    // The web package's own Vite, with its own config: the same bundling `pnpm build` does.
    const viteEntry = createRequire(join(WEB, 'package.json')).resolve('vite');
    const vite = (await import(pathToFileURL(viteEntry).href)) as typeof import('vite');
    // Vitest sets NODE_ENV=test, which would bundle React's development build; the site ships
    // the production one.
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await vite.build({
        root: WEB,
        mode: 'production',
        configFile: join(WEB, 'vite.config.ts'),
        logLevel: 'silent',
        build: { outDir, emptyOutDir: true },
      });
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }

    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    const entry = /<script type="module"[^>]*src="\/([^"]+\.js)"/.exec(html)?.[1];
    expect(entry, 'index.html loads one module script').toBeDefined();
    const gzipped = gzipSync(readFileSync(join(outDir, entry ?? ''))).length;
    expect(
      gzipped,
      `${entry} is ${(gzipped / 1000).toFixed(1)} kB gzipped; budget ${MAIN_CHUNK_BUDGET_GZIP_BYTES / 1000} kB`,
    ).toBeLessThanOrEqual(MAIN_CHUNK_BUDGET_GZIP_BYTES);
  }, 120_000);
});
