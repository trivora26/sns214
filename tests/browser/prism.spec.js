import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';

const demoEnv = (database) => ({
  DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
  PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
});

for (const viewport of [{ name: 'mobile', width: 390, height: 844 }, { name: 'desktop', width: 1440, height: 900 }]) {
  test(`${viewport.name} PRISM workspace approves, finds and revokes a delivery package across same-tab identities`, async ({ page }) => {
    const database = process.env.TEST_PRISM_DATABASE_URL;
    const hosted = process.env.PRISM_PREVIEW_APP;
    test.skip(!database && !hosted, 'Requires a local restricted PRISM database or an isolated hosted preview.');
    test.skip(Boolean(process.env.DEMO_BASE_URL) && !hosted, 'The legacy demo serves a separate test suite.');
    if (hosted) test.setTimeout(120_000);
    const run = randomUUID();
    const store = hosted ? undefined : createPrismStore(database);
    const server = hosted ? undefined : createApp(demoEnv(database), store).listen(0, '127.0.0.1');
    if (server) await once(server, 'listening');
    const base = hosted ?? `http://127.0.0.1:${server.address().port}/`;
    const title = `Private procurement ledger ${run.slice(-8)}`;
    try {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(new URL('/#prism', base).href);
      const signIn = async (role) => {
        await page.getByRole('button', { name: `Continue as ${role}` }).click();
        await expect(privacy).toBeVisible();
      };
      const signOut = () => page.getByRole('button', { name: 'Sign out' }).click();
      const navigate = async (label) => {
        if (viewport.name === 'mobile') await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await page.getByRole('link', { name: label, exact: true }).click();
      };
      const privacy = page.getByRole('heading', { name: 'Privacy Control Center' });
      const [buyer, reviewer, planner] = ['Procurement Buyer', 'Independent Reviewer', 'Production Planner'];
      const outgoing = page.getByRole('article').filter({ has: page.getByRole('heading', { name: `${title} → production` }) });
      await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
      await expect(page.getByLabel('Access token')).toHaveCount(0);
      await expect(page.locator('input')).toHaveCount(0);
      await assertWidth();
      await signIn(buyer);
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
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm approval' }).click();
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
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm revocation' }).click();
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

test('switching demo identity clears the previous one and ignores its late replies', async ({ page, context }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  const hosted = process.env.PRISM_PREVIEW_APP;
  test.skip(!database && !hosted, 'Requires a local restricted PRISM database or an isolated hosted preview.');
  test.skip(Boolean(process.env.DEMO_BASE_URL) && !hosted, 'The legacy demo serves a separate test suite.');
  if (hosted) test.setTimeout(120_000);
  const store = hosted ? undefined : createPrismStore(database);
  const server = hosted ? undefined : createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  if (server) await once(server, 'listening');
  const base = hosted ?? `http://127.0.0.1:${server.address().port}/`;
  await page.addInitScript(() => {
    window.latePainted = false;
    new MutationObserver(() => {
      if (document.body?.textContent.includes('Buyer private late answer.')) window.latePainted = true;
    }).observe(document, { childList: true, subtree: true, characterData: true });
    const original = window.fetch.bind(window);
    // Deliver the late reply even though the page aborted it.
    window.fetch = (input, options) => typeof options?.body === 'string' && options.body.includes('late buyer question')
      ? original(input, { ...options, signal: undefined })
      : original(input, options);
  });
  let started;
  const requested = new Promise((resolve) => { started = resolve; });
  let deliver;
  const released = new Promise((resolve) => { deliver = resolve; });
  await page.route('**/api/ask', async (route) => {
    const late = route.request().postDataJSON().query === 'late buyer question';
    if (late) { started(); await released; }
    return route.fulfill({ json: { mode: 'extractive', answer: late ? 'Buyer private late answer.' : 'Buyer private answer.' } });
  });
  const signIn = async (target, role) => {
    await target.getByRole('button', { name: `Continue as ${role}` }).click();
    await expect(target.getByRole('button', { name: 'Sign out' })).toBeVisible();
  };
  const ask = async (question) => {
    await page.getByLabel('Your question').fill(question);
    await page.getByRole('button', { name: 'Search evidence' }).click();
  };
  try {
    await page.goto(base);
    await signIn(page, 'Procurement Buyer');
    await page.getByRole('link', { name: 'Decision Preflight' }).click();
    await page.getByLabel('Proposed decision').fill('Private buyer draft');
    await page.getByRole('link', { name: 'Ask Nexus' }).click();
    await ask('first buyer question');
    await expect(page.getByText('Buyer private answer.')).toBeVisible();
    await ask('late buyer question');
    await requested;
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
    await expect(page.getByText('Buyer private answer.')).toHaveCount(0);
    await signIn(page, 'Production Planner');
    await expect(page.getByText('Synthetic Production Planner')).toBeVisible();
    const lateReply = page.waitForResponse((response) => response.request().postData()?.includes('late buyer question'));
    deliver();
    await lateReply;
    await page.getByRole('link', { name: 'Ask Nexus' }).click();
    await expect(page.getByText('Buyer private answer.')).toHaveCount(0);
    await expect(page.getByText('Buyer private late answer.')).toHaveCount(0);
    expect(await page.evaluate(() => window.latePainted)).toBe(false);
    await page.getByRole('link', { name: 'Decision Preflight' }).click();
    await expect(page.getByLabel('Proposed decision')).toHaveValue('');
    await page.getByRole('link', { name: 'Knowledge Library' }).click();
    await expect(page.getByRole('button', { name: 'Add source' })).toHaveCount(0);

    // Another tab switches identity; this page must drop what it was showing.
    const other = await context.newPage();
    await other.goto(base);
    await other.getByRole('button', { name: 'Sign out' }).click();
    await signIn(other, 'Independent Reviewer');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
    await expect(page.getByText('Synthetic Production Planner')).toHaveCount(0);
    // A reload cannot restore a signed-out session.
    await other.getByRole('button', { name: 'Sign out' }).click();
    await expect(other.getByRole('button', { name: 'Continue as Procurement Buyer' })).toBeEnabled();
    await other.reload();
    await expect(other.getByRole('button', { name: 'Continue as Procurement Buyer' })).toBeVisible();
    await expect(other.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  } finally {
    deliver();
    if (server) await new Promise((resolve) => server.close(resolve));
    await store?.close();
  }
});
