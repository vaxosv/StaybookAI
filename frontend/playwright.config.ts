import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  workers: 1,
  use: {
    baseURL: process.env.STAYBOOK_TEST_ORIGIN || 'http://localhost:4200',
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
  },
  reporter: 'list',
  timeout: 20000,
});
