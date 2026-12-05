// Screenshot capture for the mobile design pass. Not part of the test suite.
//   CAPTURE=before|after npx playwright test -c scripts/mobile-capture/playwright.config.js
// Needs TEST_PRISM_DATABASE_URL for the role-selection and sharing pages.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /capture\.spec\.js$/,
  workers: 1,
  timeout: 180_000,
  use: { baseURL: 'http://127.0.0.1:3018', reducedMotion: 'reduce' },
  webServer: { command: 'npm run start', port: 3018, env: { PORT: '3018', DEMO_MODE: 'true', DATABASE_URL: '' } },
});
