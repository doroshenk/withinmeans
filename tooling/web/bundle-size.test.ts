import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';

const WEB = fileURLToPath(new URL('../../packages/web/', import.meta.url));

/**
 * H-15: the JavaScript every visitor downloads before the first screen: the entry chunk plus every
 * chunk index.html preloads with it (React, the domain rules and Zod, shared bits). Pages other than
 * the dashboard and sign-in load when opened (React.lazy in App.tsx). The first split took this from
 * 246.5 kB to 194.0 kB gzipped; the budget leaves about 10% for growth. Raise it only on purpose,
 * with the reason in the PR.
 */
const FIRST_LOAD_BUDGET_GZIP_BYTES = 215_000;

/** The part of Vite's API used here (tooling/ has no `vite` dependency of its own). */
interface ViteBuild {
  build(config: Record<string, unknown>): Promise<unknown>;
}

describe('H-15: first-load size', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'wm-web-build-'));
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  it(`H-15: the first-load JavaScript is at most ${FIRST_LOAD_BUDGET_GZIP_BYTES / 1000} kB gzipped`, async () => {
    // The web package's own Vite, with its own config: the same bundling `pnpm build` does.
    const viteEntry = createRequire(join(WEB, 'package.json')).resolve('vite');
    const vite = (await import(pathToFileURL(viteEntry).href)) as ViteBuild;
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
    const preloaded = [...html.matchAll(/<link rel="modulepreload"[^>]*href="\/([^"]+\.js)"/g)].map(
      (m) => m[1] ?? '',
    );
    // Every script index.html names must be counted, whatever the attribute order a future Vite uses.
    const named = new Set([...html.matchAll(/["/](assets\/[^"]+\.js)"/g)].map((m) => m[1]));
    expect(new Set([entry, ...preloaded])).toEqual(named);
    const sizes = [entry ?? '', ...preloaded].map(
      (file) => [file, gzipSync(readFileSync(join(outDir, file))).length] as const,
    );
    const total = sizes.reduce((sum, [, size]) => sum + size, 0);
    const detail = sizes.map(([file, size]) => `${file} ${(size / 1000).toFixed(1)} kB`).join(', ');
    expect(
      total,
      `first load is ${(total / 1000).toFixed(1)} kB gzipped (${detail}); budget ${FIRST_LOAD_BUDGET_GZIP_BYTES / 1000} kB`,
    ).toBeLessThanOrEqual(FIRST_LOAD_BUDGET_GZIP_BYTES);
  }, 120_000);
});
