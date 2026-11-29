import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 120_000,
  expect: { timeout: 12_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: './tests/results',
  use: {
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
