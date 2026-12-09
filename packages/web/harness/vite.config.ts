import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import app from '../vite.config';

// A production build of the harness page, so the browser test runs the same bundling the site does.
export default mergeConfig(
  app,
  defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    build: {
      outDir: fileURLToPath(new URL('../dist-harness', import.meta.url)),
      emptyOutDir: true,
      rollupOptions: {
        input: ['year-review.html', 'home.html', 'app.html', 'paychecks.html', 'income.html'].map(
          (page) => fileURLToPath(new URL(page, import.meta.url)),
        ),
      },
    },
    preview: { port: 5180, strictPort: true },
  }),
);
