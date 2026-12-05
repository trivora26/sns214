import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';

const phase = process.env.CAPTURE ?? 'after';
const out = new URL(`../../docs/screenshots/mobile-pass/${phase}/`, import.meta.url);
const metrics = {};
const H = 664;

async function shot(page, name, width = 390) {
  await mkdir(out, { recursive: true });
  await page.evaluate(() => document.fonts?.ready);
  // A confirmation toast from the previous step would cover the page; let it go.
  await page.evaluate(() => { document.querySelector('#toast').className = ''; });
  await page.waitForTimeout(150);
  await page.screenshot({ path: new URL(`${name}-viewport.png`, out).pathname });
  await page.screenshot({ path: new URL(`${name}-full.png`, out).pathname, fullPage: true });
  metrics[name] = await page.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    header: document.querySelector('.topbar')?.getBoundingClientRect().height ?? null,
  }));
  metrics[name].width = width;
}

test.afterAll(async () => {
  const file = new URL('metrics.json', out);
  const previous = await readFile(file, 'utf8').then(JSON.parse).catch(() => ({}));
  await writeFile(file, `${JSON.stringify({ ...previous, ...metrics }, null, 2)}\n`);
});

const menu = async (page, label) => {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('link', { name: label, exact: true }).click();
};

test('legacy demo pages at 390', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: H });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Intelligence overview' })).toBeVisible();
  await shot(page, 'legacy-overview-idle');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await shot(page, 'menu-drawer');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Simulate policy update' }).click();
  await expect(page.getByRole('heading', { name: 'Knowledge CI' })).toBeVisible();
  await shot(page, 'knowledge-ci');
  await page.goto('/#overview');
  await expect(page.getByRole('heading', { name: 'Intelligence overview' })).toBeVisible();
  await shot(page, 'legacy-overview-pending');
  await page.goto('/#reviews');
  await expect(page.getByRole('heading', { name: 'Memory PR' })).toBeVisible();
  await shot(page, 'memory-pr');
  await page.getByRole('button', { name: 'Review Memory PR' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'dialog-review');
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await page.goto('/#library');
  await expect(page.getByRole('heading', { name: 'Knowledge Library' })).toBeVisible();
  await shot(page, 'library');
  await page.getByRole('button', { name: /^Versions/ }).first().click();
  await shot(page, 'dialog-versions');
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Add source' }).click();
  await shot(page, 'dialog-add-source');
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await page.goto('/#ask');
  await page.getByLabel('Your question').fill('What is the current production retry limit?');
  await page.getByRole('button', { name: 'Search evidence' }).click();
  await expect(page.locator('.answer')).toBeVisible();
  await shot(page, 'ask');
  await page.goto('/#decisions');
  await expect(page.getByRole('heading', { name: 'Decision DNA' })).toBeVisible();
  await shot(page, 'decisions');
  await page.goto('/#timeline');
  await expect(page.getByRole('heading', { name: 'Knowledge Timeline' })).toBeVisible();
  await shot(page, 'timeline');
  await page.goto('/#radar');
  await expect(page.getByRole('heading', { name: 'ECHO Radar' })).toBeVisible();
  await shot(page, 'radar');
  await page.goto('/#preflight');
  await page.getByLabel('Proposed decision').fill('Keep five retries for the next production rollout.');
  await page.getByRole('button', { name: 'Check proposal' }).click();
  await expect(page.getByRole('heading', { name: 'Evidence briefing' })).toBeVisible();
  await shot(page, 'preflight');
  await page.request.post('/api/demo/reset', { headers: { 'X-Nexus-Request': '1' } });
});

test('legacy overview at 1440', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Intelligence overview' })).toBeVisible();
  await shot(page, 'desktop-legacy-overview', 1440);
});

const demoEnv = (database) => ({
  DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
  PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
});

const TITLES = ['Supplier lead-time register', 'BRACKET-12 tooling quote', 'Frame alloy price list', 'Logistics carrier scorecard',
  'Fastener audit notes', 'Q3 sourcing plan', 'Casting vendor shortlist', 'Inbound inspection checklist', 'Packaging spec revision',
  'Dual-sourcing decision record', 'Freight surcharge memo'];

test('PRISM sharing pages', async ({ page }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  test.skip(!database, 'Requires TEST_PRISM_DATABASE_URL');
  const store = createPrismStore(database);
  const server = createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { 'X-Nexus-Request': '1' };
  const as = async (identity) => {
    const response = await page.request.post(`${base}/api/session`, { data: { identity }, headers });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).session;
  };
  try {
    const buyer = await as('buyer');
    for (const title of TITLES) {
      const response = await page.request.post(`${base}/api/ingest`, { headers: { ...headers, 'X-Nexus-Session': buyer },
        data: { title, project: 'Synthetic sourcing', kind: 'report', text: `${title}. Synthetic procurement text for the demo. Delivery of BRACKET-12 may move four days.` } });
      expect(response.ok(), await response.text()).toBeTruthy();
    }
    const state = await (await page.request.get(`${base}/api/state`, { headers: { 'X-Nexus-Session': buyer } })).json();
    const first = state.sources.find((entry) => entry.title === TITLES[1]);
    const propose = (expires) => page.request.post(`${base}/api/prism/disclosures`, { headers: { ...headers, 'X-Nexus-Session': buyer }, data: {
      sourceId: first.id, recipientDepartment: 'production', purpose: 'delivery-planning', expiresAt: new Date(Date.now() + expires).toISOString(),
      fields: { component: 'BRACKET-12', delayDays: 4, scheduleImpact: 'possible', mitigation: 'planned' }, reason: 'Planner needs the slip for the line schedule.' } });
    const approvedRelease = await (await propose(5 * 86_400_000)).json();
    const pendingRelease = await (await propose(2 * 86_400_000)).json();
    const reviewer = await as('reviewer');
    const reviewed = await page.request.post(`${base}/api/prism/disclosures/${approvedRelease.id}/review`, { headers: { ...headers, 'X-Nexus-Session': reviewer }, data: { outcome: 'approved' } });
    expect(reviewed.ok(), await reviewed.text()).toBeTruthy();
    expect(pendingRelease.id).toBeTruthy();
    await page.request.delete(`${base}/api/session`, { headers: { ...headers, 'X-Nexus-Session': reviewer } });

    for (const width of [390, 1440]) {
      const tag = width === 390 ? '' : 'desktop-';
      await page.setViewportSize({ width, height: width === 390 ? H : 900 });
      await page.goto(`${base}/#prism`);
      await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
      await shot(page, `${tag}roles`, width);
      if (width === 390) {
        metrics.roles.firstContinueBottom = await page.getByRole('button', { name: 'Continue as Procurement Buyer' }).evaluate((el) => el.getBoundingClientRect().bottom);
        metrics.roles.lastContinueBottom = await page.getByRole('button', { name: 'Continue as Production Planner' }).evaluate((el) => el.getBoundingClientRect().bottom);
      }
      for (const [role, key] of [['Procurement Buyer', 'buyer'], ['Independent Reviewer', 'reviewer'], ['Production Planner', 'planner']]) {
        await page.getByRole('button', { name: `Continue as ${role}` }).click();
        await expect(page.getByRole('heading', { name: 'Privacy Control Center' })).toBeVisible();
        await expect(page.locator('.prism-ui')).toBeVisible();
        await shot(page, `${tag}sharing-${key}`, width);
        if (width === 390 || key === 'buyer') {
          await page.goto(`${base}/#overview`);
          await expect(page.getByRole('heading', { name: 'Intelligence overview' })).toBeVisible();
          await shot(page, `${tag}overview-${key}`, width);
        }
        if (width === 390 && key === 'buyer') {
          await page.goto(`${base}/#library`);
          await expect(page.getByRole('heading', { name: 'Knowledge Library' })).toBeVisible();
          await shot(page, 'library-buyer');
        }
        await page.getByRole('button', { name: 'Sign out' }).click();
        await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
      }
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
