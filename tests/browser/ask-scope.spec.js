import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';
import { openPage } from './navigation.js';

test('a previous question is sent as context only within the same search scope', async ({ page }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  test.skip(!database, 'Requires a local restricted PRISM database.');
  const store = createPrismStore(database);
  const server = createApp({ DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
    PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}` }, store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const sent = [];
    page.on('request', (request) => { if (request.url().endsWith('/api/ask')) sent.push(request.postDataJSON()); });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.getByRole('button', { name: 'Continue as Procurement Buyer' }).click();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await openPage(page, 'Ask Nexus');
    const ask = async (text, scope) => {
      await page.getByLabel('Your question').fill(text);
      await page.getByLabel('Search scope').selectOption(scope);
      const reply = page.waitForResponse((response) => response.url().endsWith('/api/ask'));
      await page.getByRole('button', { name: 'Search evidence' }).click();
      await reply;
      await expect(page.getByRole('heading', { level: 2, name: text })).toBeVisible();
    };
    await ask('What is the delivery delay?', 'released');
    await ask('What about the bracket?', 'vault');
    await ask('And its lead time?', 'vault');
    await ask('When does it arrive?', 'released');
    expect(sent.map((body) => body.followup)).toEqual(['', '', 'What about the bracket?', '']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
