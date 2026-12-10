import { describe, expect, it, vi } from 'vitest';
import main from './main.tsx?raw';

describe('H-02 review: Zod without its eval probe, in the browser only', () => {
  it('importing it turns jitless on', async () => {
    vi.resetModules();
    const { z } = await import('zod');
    z.config({ jitless: false });

    await import('./jitless');

    expect(z.config().jitless).toBe(true);
  });

  it('is the app’s first import, so no schema is built before it', () => {
    const firstImport = /^import\s+[^;]*;/m.exec(main)?.[0];

    expect(firstImport).toBe("import './jitless';");
  });
});
