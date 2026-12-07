import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'db',
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
    // Starts the run's one Postgres container (and may pull the image). With DSQL_ENDPOINT set
    // (conformance run), starts none and clears leftover test schemas instead.
    globalSetup: ['./src/testing/globalSetup.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/testing/**',
        'src/index.ts',
        'src/cli/migrate.ts',
        // The command wiring: AWS calls only.
        'src/cli/seed.ts',
        'src/cli/wake.ts',
        'src/cli/lookupClusterEndpoint.ts',
      ],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 90 },
    },
  },
});
