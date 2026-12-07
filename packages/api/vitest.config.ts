import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'api',
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
    // One Postgres container for the run, shared by every test file.
    globalSetup: ['../db/src/testing/globalSetup.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/testing.ts',
        'src/index.ts',
        'src/lambda.ts',
        'src/exportLambda.ts',
      ],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 90 },
    },
  },
});
