import { defineConfig } from '@playwright/test';

const cloud = process.env.DEMO_BASE_URL;
export default defineConfig({
  testDir: './tests/browser',
  use: { baseURL: cloud || 'http://127.0.0.1:3017' },
  ...(cloud ? {} : { webServer: { command: 'npm run start', port: 3017, env: { PORT: '3017', DEMO_MODE: 'true', DATABASE_URL: '' } } }),
});
