import { readFileSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testMatch: 'admin.spec.mjs',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: 'line',
  use: {
    baseURL: readFileSync('url', 'utf8'),
    launchOptions: { executablePath: process.env.CIBENCH_LOCAL_CHROMIUM },
  },
});
