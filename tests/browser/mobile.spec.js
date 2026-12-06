import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { openPage } from './navigation.js';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';

// Mobile design pass: phone targets at 390 x 664 (an iPhone 13 visible viewport),
// no overflow at 320, 390 and 430, folds that open by keyboard, and wide layouts
// that show every folded part with no toggle.

const phone = { width: 390, height: 664 };
const widths = [320, 390, 430];
const scrollWidth = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const bottom = (locator) => locator.evaluate((element) => element.getBoundingClientRect().bottom);
const smallTargets = (page) => page.evaluate(() => [...document.querySelectorAll('main button, main a.button, main select, main input:not([type=checkbox]), .topbar button')]
  .filter((element) => element.checkVisibility())
  .filter((element) => element.getBoundingClientRect().height < 43.5)
  .map((element) => element.textContent.trim() || element.getAttribute('aria-label')));
const smallInputs = (page) => page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]), select, textarea')]
  .filter((element) => element.checkVisibility() && parseFloat(getComputedStyle(element).fontSize) < 16).map((element) => element.id));

const demoEnv = (database) => ({
  DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
  PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
});

// A buyer vault with eleven unlinked synthetic sources, one approved and one pending release.
async function seededPrism(page) {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  const store = createPrismStore(database);
  const server = createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { 'X-Nexus-Request': '1' };
  const as = async (identity) => (await (await page.request.post(`${base}/api/session`, { data: { identity }, headers })).json()).session;
  const buyer = await as('buyer');
  for (let index = 1; index <= 11; index += 1) {
    const response = await page.request.post(`${base}/api/ingest`, { headers: { ...headers, 'X-Nexus-Session': buyer },
      data: { title: `Synthetic sourcing record ${index}`, project: 'Synthetic', kind: 'report', text: `Synthetic record ${index}. Delivery of BRACKET-12 may move four days.` } });
    expect(response.ok()).toBeTruthy();
  }
  const state = await (await page.request.get(`${base}/api/state`, { headers: { 'X-Nexus-Session': buyer } })).json();
  const propose = async (days) => (await (await page.request.post(`${base}/api/prism/disclosures`, { headers: { ...headers, 'X-Nexus-Session': buyer }, data: {
    sourceId: state.sources[0].id, recipientDepartment: 'production', purpose: 'delivery-planning', expiresAt: new Date(Date.now() + days * 86_400_000).toISOString(),
    fields: { component: 'BRACKET-12', delayDays: 4, scheduleImpact: 'possible', mitigation: 'planned' }, reason: 'Synthetic reason.' } })).json()).id;
  const approved = await propose(5);
  await propose(2);
  const reviewer = await as('reviewer');
  expect((await page.request.post(`${base}/api/prism/disclosures/${approved}/review`, { headers: { ...headers, 'X-Nexus-Session': reviewer }, data: { outcome: 'approved' } })).ok()).toBeTruthy();
  await page.request.delete(`${base}/api/session`, { headers: { ...headers, 'X-Nexus-Session': reviewer } });
  return { base, close: async () => { await new Promise((resolve) => server.close(resolve)); await store.close(); } };
}

test('phone role selection shows all three identities and their actions early, and the header is one compact bar', async ({ page }) => {
  test.skip(!process.env.TEST_PRISM_DATABASE_URL, 'Requires a local restricted PRISM database.');
  const { base, close } = await seededPrism(page);
  try {
    await page.setViewportSize(phone);
    await page.goto(`${base}/#prism`);
    await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
    const first = page.getByRole('button', { name: 'Continue as Procurement Buyer' });
    await expect(first).toBeInViewport({ ratio: 1 });
    expect(await bottom(first)).toBeLessThanOrEqual(phone.height - 120);
    expect(await bottom(page.getByRole('button', { name: 'Continue as Production Planner' }))).toBeLessThanOrEqual(phone.height * 1.3);
    await expect(page.getByText(/Synthetic demonstration/)).toBeVisible();
    await expect(page.locator('.role-art .bstep').first()).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);

    await page.getByRole('button', { name: 'Continue as Independent Reviewer' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy Control Center' })).toBeVisible();
    const bar = await page.locator('.topbar').boundingBox();
    expect(bar.height).toBeLessThanOrEqual(84);
    // The identity name stays on one line.
    const name = page.locator('.identity strong');
    await expect(name).toHaveText('Synthetic Procurement Reviewer');
    expect((await name.boundingBox()).height).toBeLessThanOrEqual(24);
    for (const label of ['Add source', 'Sign out']) await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  } finally {
    await close();
  }
});

test('phone sharing page puts the next task first, stays bounded and opens every fold by keyboard', async ({ page }) => {
  test.skip(!process.env.TEST_PRISM_DATABASE_URL, 'Requires a local restricted PRISM database.');
  const { base, close } = await seededPrism(page);
  try {
    await page.setViewportSize(phone);
    await page.goto(`${base}/#prism`);
    await page.getByRole('button', { name: 'Continue as Independent Reviewer' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy Control Center' })).toBeVisible();
    const pending = page.getByRole('article').filter({ hasText: 'pending · delivery-planning' });
    await expect(pending.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(2600);
    // Outgoing releases come before the closed boundary explanation's content and the empty sections.
    expect(await pending.evaluate((element) => element.getBoundingClientRect().top)).toBeLessThan(phone.height * 1.2);
    await expect(pending.getByText('v1', { exact: true })).toBeVisible();

    // The boundary explanation sits behind "About this view", opened by keyboard.
    const about = page.locator('.boundary-section summary', { hasText: 'About this view' });
    await expect(page.locator('.boundary-section .bstep').first()).toBeHidden();
    await about.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.boundary-section')).toHaveAttribute('open', '');
    for (const step of await page.locator('.boundary-section .bstep').all()) await expect(step).toBeVisible();

    await expect(pending.getByText('Proposed by')).toBeHidden();
    await pending.getByRole('button', { name: /^Release details/ }).press('Enter');
    await expect(pending.getByText('Proposed by')).toBeVisible();

    // Empty states are one line, with no explanation panel.
    const inbox = page.locator('section.section-block').filter({ has: page.getByRole('heading', { name: 'Released packages' }) });
    await expect(inbox.getByText('No released packages available.')).toBeVisible();
    await expect(inbox.locator('.empty-structured')).toHaveCount(0);

    const form = page.getByRole('button', { name: 'New release' });
    await expect(page.getByLabel('Recipient department')).toBeHidden();
    await expect(form).toHaveAttribute('aria-expanded', 'false');
    await form.press('Enter');
    await expect(form).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('Recipient department')).toBeVisible();
    expect(await smallInputs(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);

    // The overview keeps the map behind one control; there it lists four unlinked titles and puts the other seven behind a toggle.
    await openPage(page, 'Briefing');
    await page.getByRole('button', { name: 'Show map' }).click();
    const chips = page.locator('.overview-map .map-chips li');
    await expect(chips).toHaveCount(11);
    expect(await chips.evaluateAll((items) => items.filter((item) => item.checkVisibility()).length)).toBe(4);
    await page.getByRole('button', { name: /^Show all 11/ }).click();
    expect(await chips.evaluateAll((items) => items.filter((item) => item.checkVisibility()).length)).toBe(11);
    await expect(page.getByText('All 11 sources in this vault are shown.')).toBeVisible();

    // At desktop width nothing is folded and no toggle is shown.
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPage(page, 'Sharing');
    await expect(pending.getByText('Proposed by')).toBeVisible();
    // The release form opened on the phone stays open for this identity.
    await expect(page.getByRole('button', { name: 'New release' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('Recipient department')).toBeVisible();
    expect(await page.locator('.fold-toggle').evaluateAll((items) => items.filter((item) => item.checkVisibility()).length)).toBe(0);
  } finally {
    await close();
  }
});

for (const width of widths) {
  test(`PRISM pages do not overflow at ${width} px`, async ({ page }) => {
    test.skip(!process.env.TEST_PRISM_DATABASE_URL, 'Requires a local restricted PRISM database.');
    const { base, close } = await seededPrism(page);
    try {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(`${base}/#prism`);
      await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
      expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
      for (const role of ['Procurement Buyer', 'Independent Reviewer', 'Production Planner']) {
        await page.getByRole('button', { name: `Continue as ${role}` }).click();
        await expect(page.getByRole('heading', { name: 'Privacy Control Center' })).toBeVisible();
        for (const toggle of await page.locator('.fold-toggle').all()) await toggle.click();
        expect(await scrollWidth(page), `${role} sharing`).toBeLessThanOrEqual(width);
        for (const hash of ['overview', 'library']) {
          await page.goto(`${base}/#${hash}`);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          expect(await scrollWidth(page), `${role} ${hash}`).toBeLessThanOrEqual(width);
        }
        await page.getByRole('button', { name: 'Sign out' }).click();
        await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
      }
    } finally {
      await close();
    }
  });

  test(`legacy pages, navigation bar and dialogs do not overflow at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 664 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Briefing', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Simulate policy update' }).click();
    await expect(page.getByRole('heading', { name: 'Knowledge CI' })).toBeVisible();
    for (const hash of ['overview', 'library', 'ask', 'decisions', 'timeline', 'radar', 'ci', 'preflight', 'reviews']) {
      await page.goto(`/#${hash}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      for (const toggle of await page.locator('main .fold-toggle').all()) await toggle.click();
      expect(await scrollWidth(page), hash).toBeLessThanOrEqual(width);
      expect(await smallInputs(page), hash).toEqual([]);
    }
    await page.getByRole('button', { name: 'Review Memory PR' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(width);
    expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Add source' }).click();
    expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(width);
    expect(await smallInputs(page)).toEqual([]);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await page.request.post('/api/demo/reset', { headers: { 'X-Nexus-Request': '1' } });
  });
}

test('phone navigation bar fits every destination, Library results are on the first screen and filters wait behind "Filters"', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto('/#library');
  await expect(page.getByRole('heading', { name: 'Knowledge Library' })).toBeVisible();
  const header = await page.locator('.topbar').boundingBox();
  expect(header.height).toBeLessThanOrEqual(84);
  const firstRecord = page.locator('article.record-card').first();
  expect(await firstRecord.evaluate((element) => element.getBoundingClientRect().top)).toBeLessThan(phone.height - 120);
  await expect(page.getByLabel('Find a source')).toBeVisible();
  await expect(page.getByLabel('Filter by kind')).toBeHidden();
  const filters = page.getByRole('button', { name: 'Filters' });
  await filters.click();
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  await page.getByLabel('Filter by kind').selectOption('policy');
  await expect(filters).toContainText('1 active');
  await expect(page.getByText(/^Showing \d+ of \d+$/)).toBeVisible();
  await filters.click();
  await expect(page.getByLabel('Filter by kind')).toBeHidden();
  await expect(filters).toContainText('1 active');

  const navigation = page.getByRole('navigation', { name: 'Workspace navigation' });
  // Memory PR sits under the Memory destination, whose open count stays visible here.
  await expect(navigation.getByRole('link', { name: /^Memory( \d+ open reviews?)?$/ })).toBeInViewport({ ratio: 1 });
  await expect(navigation.getByRole('link', { name: 'Explore', exact: true })).toBeInViewport({ ratio: 1 });
  const heights = await navigation.getByRole('link').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  expect(await navigation.evaluate((element) => Math.round(element.getBoundingClientRect().bottom))).toBe(phone.height);

  // A record opens in the reading pane in place of the list, and Back returns to it.
  const title = (await firstRecord.getByRole('heading').textContent()).trim();
  await firstRecord.getByRole('button', { name: title, exact: true }).click();
  const pane = page.getByRole('region', { name: 'Reading pane' });
  await expect(pane).toBeFocused();
  await expect(pane.locator('.record-text')).toBeVisible();
  await expect(firstRecord).toBeHidden();
  expect(await smallTargets(page)).toEqual([]);
  await pane.getByRole('button', { name: 'Back to records' }).click();
  await expect(firstRecord.getByRole('button', { name: title, exact: true })).toBeFocused();
  // The typed filters survive reading a record.
  await expect(filters).toContainText('1 active');

  // Desktop shows every filter and no toggle.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByLabel('Filter by kind')).toBeVisible();
  await expect(filters).toBeHidden();
});
