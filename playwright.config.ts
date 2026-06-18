import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/ui',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: 'http://127.0.0.1:8080',
    viewport: { width: 1440, height: 1100 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    headless: true,
  },
  webServer: {
    command: 'node services/local/server.mjs',
    url: 'http://127.0.0.1:8080/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
    env: { DATABASE_PATH: '.local/ui-test.db', RUN_ID: 'ui01' },
  },
  reporter: [['list']],
});
