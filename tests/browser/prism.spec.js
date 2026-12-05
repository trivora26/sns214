import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';

for (const viewport of [{ name: 'mobile', width: 390, height: 844 }, { name: 'desktop', width: 1440, height: 900 }]) {
  test(`${viewport.name} PRISM workspace approves, finds and revokes a delivery package across same-tab identities`, async ({ page }) => {
    const database = process.env.TEST_PRISM_DATABASE_URL;
    const hosted = process.env.PRISM_PREVIEW_APP;
    test.skip(!database && !hosted, 'Requires a local restricted PRISM database or an isolated hosted preview.');
    test.skip(Boolean(process.env.DEMO_BASE_URL) && !hosted, 'The legacy demo serves a separate test suite.');
    if (hosted) test.setTimeout(120_000);
    const workspace = `prism-browser-${randomUUID()}`;
    const accounts = [
      ['buyer', 'procurement', 'contributor'], ['reviewer', 'procurement', 'reviewer'], ['planner', 'production', 'contributor'],
    ].map(([id, department, role]) => {
      const token = randomBytes(32).toString('hex');
      return { id, department, role, workspace, token, tokenHash: createHash('sha256').update(token).digest('hex') };
    });
    const [buyer, reviewer, planner] = hosted ? ['BUYER', 'REVIEWER', 'PLANNER'].map((id) => {
      const token = process.env[`PRISM_${id}_TOKEN`];
      if (!token) throw new Error('A preview account token is missing.');
      return { token };
    }) : accounts;
    const store = hosted ? undefined : createPrismStore(database);
    const server = hosted ? undefined : createApp({
      DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DATABASE_URL: database,
      NEXUS_ACCOUNTS: JSON.stringify(accounts.map(({ token, ...account }) => account)),
    }, store).listen(0, '127.0.0.1');
    if (server) await once(server, 'listening');
    const base = hosted ?? `http://127.0.0.1:${server.address().port}/`;
    const title = `Private procurement ledger ${workspace.slice(-8)}`;
    try {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(new URL('/#prism', base).href);
      const signIn = async (account) => {
        await page.getByLabel('Access token').fill(account.token);
        await page.getByRole('button', { name: 'Open workspace' }).click();
      };
      const signOut = () => page.getByRole('button', { name: 'Sign out' }).click();
      const navigate = async (label) => {
        if (viewport.name === 'mobile') await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await page.getByRole('link', { name: label, exact: true }).click();
      };
      const privacy = page.getByRole('heading', { name: 'Privacy Control Center' });
      const outgoing = page.getByRole('article').filter({ has: page.getByRole('heading', { name: `${title} → production` }) });
      await signIn(buyer);
      await expect(privacy).toBeVisible();
      await navigate('Knowledge Library');
      await page.getByRole('button', { name: 'Add source' }).click();
      await page.getByLabel('Title').fill(title);
      await page.getByLabel('Or paste source text').fill('Procurement ledger price 987654. Delivery moved six days.');
      await page.getByRole('button', { name: 'Ingest source' }).click();
      await expect(page.getByRole('heading', { name: title })).toBeVisible();

      await navigate('Privacy Control Center');
      await page.getByLabel('Recipient department').selectOption('production');
      await page.getByLabel('Private source').selectOption({ label: title });
      await page.getByLabel('Component', { exact: true }).selectOption('BRACKET-12');
      await page.getByLabel('Delay (days)').fill('6');
      await page.getByLabel('Schedule impact').selectOption('confirmed');
      await page.getByLabel('Expires at (local time)').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
      await page.getByRole('button', { name: 'Propose release' }).click();
      await expect(outgoing.getByText('pending · delivery-planning', { exact: false })).toBeVisible();
      await expect(outgoing.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);

      await signOut();
      await signIn(reviewer);
      await outgoing.getByRole('button', { name: 'Approve', exact: true }).click();
      await expect(outgoing.getByText('approved · delivery-planning', { exact: false })).toBeVisible();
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
      await outgoing.getByRole('button', { name: 'Revoke', exact: true }).click();
      await expect(outgoing.getByText('revoked · delivery-planning', { exact: false })).toBeVisible();
      await signOut();
      await signIn(planner);
      await expect(page.getByText('No released packages available.')).toBeVisible();

      async function assertWidth() {
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      }
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await store?.close();
    }
  });
}
