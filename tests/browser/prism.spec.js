import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';

test('mobile PRISM workspace approves, finds and revokes a delivery package across same-tab identities', async ({ page }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  test.skip(!database || Boolean(process.env.DEMO_BASE_URL), 'Requires a local restricted PRISM test database.');
  const workspace = `prism-browser-${randomUUID()}`;
  const accounts = [
    ['buyer', 'procurement', 'contributor'], ['reviewer', 'procurement', 'reviewer'], ['planner', 'production', 'contributor'],
  ].map(([id, department, role]) => {
    const token = randomBytes(32).toString('hex');
    return { id, department, role, workspace, token, tokenHash: createHash('sha256').update(token).digest('hex') };
  });
  const [buyer, reviewer, planner] = accounts;
  const store = createPrismStore(database);
  const server = createApp({
    DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DATABASE_URL: database,
    NEXUS_ACCOUNTS: JSON.stringify(accounts.map(({ token, ...account }) => account)),
  }, store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`http://127.0.0.1:${server.address().port}/#prism`);
    const signIn = async (account) => {
      await page.getByLabel('Access token').fill(account.token);
      await page.getByRole('button', { name: 'Open workspace' }).click();
    };
    const signOut = () => page.getByRole('button', { name: 'Sign out' }).click();
    const navigate = async (label) => {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await page.getByRole('link', { name: label, exact: true }).click();
    };
    const privacy = page.getByRole('heading', { name: 'Privacy Control Center' });
    await signIn(buyer);
    await expect(privacy).toBeVisible();
    await navigate('Knowledge Library');
    await page.getByRole('button', { name: 'Add source' }).click();
    await page.getByLabel('Title').fill('Private procurement ledger');
    await page.getByLabel('Or paste source text').fill('Procurement ledger price 987654. Delivery moved six days.');
    await page.getByRole('button', { name: 'Ingest source' }).click();
    await expect(page.getByRole('heading', { name: 'Private procurement ledger' })).toBeVisible();

    await navigate('Privacy Control Center');
    await page.getByLabel('Recipient department').selectOption('production');
    await page.getByLabel('Component', { exact: true }).selectOption('BRACKET-12');
    await page.getByLabel('Delay (days)').fill('6');
    await page.getByLabel('Schedule impact').selectOption('confirmed');
    await page.getByLabel('Expires at (local time)').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
    await page.getByRole('button', { name: 'Propose release' }).click();
    await expect(page.getByText('pending · delivery-planning', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);

    await signOut();
    await signIn(reviewer);
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByText('approved · delivery-planning', { exact: false })).toBeVisible();
    await signOut();
    await signIn(planner);
    await expect(page.getByRole('heading', { name: 'Delivery update from procurement' })).toBeVisible();
    await expect(page.getByText('Private procurement ledger')).toHaveCount(0);
    await expect(page.getByText('987654')).toHaveCount(0);
    await assertWidth();
    await navigate('Ask Nexus');
    await page.getByLabel('Search scope').selectOption('released');
    await page.getByLabel('Your question').fill('What is the BRACKET-12 delivery delay?');
    await page.getByRole('button', { name: 'Search evidence' }).click();
    await expect(page.getByText(/delay 6 days/)).toBeVisible();
    await page.getByRole('button', { name: /Approved delivery package/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Released by procurement');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await navigate('Privacy Control Center');
    await signOut();
    await signIn(reviewer);
    await page.getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect(page.getByText('revoked · delivery-planning', { exact: false })).toBeVisible();
    await signOut();
    await signIn(planner);
    await expect(page.getByText('No released packages available.')).toBeVisible();

    async function assertWidth() {
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
