import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';
import { openPage } from './navigation.js';

// Primary navigation: Briefing, Memory, Discover and, where departmental sharing exists,
// Sharing. Memory and Discover show their pages as tabs; every earlier hash still opens its page.

const routes = [
  ['overview', 'Briefing', null],
  ['library', 'Knowledge Library', 'Memory'],
  ['decisions', 'Decision DNA', 'Memory'],
  ['timeline', 'Knowledge Timeline', 'Memory'],
  ['reviews', 'Memory PR', 'Memory'],
  ['ask', 'Ask Nexus', 'Discover'],
  ['radar', 'ECHO Radar', 'Discover'],
  ['ci', 'Knowledge CI', 'Discover'],
  ['preflight', 'Decision Preflight', 'Discover'],
];
const countSuffix = '( \\d+ open reviews?)?';
const primary = (page) => page.getByRole('navigation', { name: 'Workspace navigation' });
// Located by its visible label so its state can be read while the phone drawer is closed.
const destination = (page, name) => page.locator('.sidebar nav a').filter({ has: page.locator('.nav-text', { hasText: new RegExp(`^${name}$`) }) });
const scrollWidth = (page) => page.evaluate(() => document.documentElement.scrollWidth);

async function expectPage(page, hash, name, section) {
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  await expect(page).toHaveTitle(`${name} · Neural Nexus`);
  if (!section) {
    await expect(destination(page, name)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.subnav')).toHaveCount(0);
    return;
  }
  await expect(destination(page, section)).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.sidebar nav [aria-current]')).toHaveCount(1);
  const tabs = page.getByRole('navigation', { name: `${section} pages` });
  await expect(tabs.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(tabs.locator('[aria-current="page"]')).toHaveAttribute('href', `#${hash}`);
  await expect(tabs.locator('[aria-current="page"]')).toContainText(name);
}

test('legacy mode shows three destinations and every earlier hash still renders its page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [hash, name, section] of routes) {
    await page.goto(`/#${hash}`);
    await expectPage(page, hash, name, section);
    await expect(primary(page).getByRole('link')).toHaveText(['Briefing', new RegExp(`^Memory${countSuffix}$`), 'Discover'], { useInnerText: true });
  }
  // Without departmental sharing, the sharing hash falls back to the Briefing.
  await page.goto('/#prism');
  await expectPage(page, 'overview', 'Briefing', null);
  await expect(primary(page).getByRole('link', { name: 'Sharing' })).toHaveCount(0);
  // A destination opens its first page; within it, the destination link keeps the page.
  await destination(page, 'Discover').click();
  await expectPage(page, 'ask', 'Ask Nexus', 'Discover');
  await page.getByRole('navigation', { name: 'Discover pages' }).getByRole('link', { name: 'Knowledge CI' }).click();
  await expectPage(page, 'ci', 'Knowledge CI', 'Discover');
  await expect(destination(page, 'Discover')).toHaveAttribute('href', '#ci');
  await expect(destination(page, 'Memory')).toHaveAttribute('href', '#library');
});

test('tabs work by keyboard and focus moves to the page after each choice', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#ask');
  await expectPage(page, 'ask', 'Ask Nexus', 'Discover');
  const tabs = page.getByRole('navigation', { name: 'Discover pages' });
  await tabs.getByRole('link', { name: 'Ask Nexus' }).focus();
  await page.keyboard.press('Tab');
  await expect(tabs.getByRole('link', { name: 'ECHO Radar' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#radar$/);
  await expectPage(page, 'radar', 'ECHO Radar', 'Discover');
  await expect(page.getByRole('main')).toBeFocused();
  // The tabs are the first stop inside the page, so the next one is a single Tab away.
  await page.keyboard.press('Tab');
  await expect(tabs.getByRole('link', { name: 'Ask Nexus' })).toBeFocused();
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('Tab');
  await expect(tabs.getByRole('link', { name: 'Decision Preflight' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expectPage(page, 'preflight', 'Decision Preflight', 'Discover');
  // The primary destination works by keyboard too.
  await destination(page, 'Memory').focus();
  await page.keyboard.press('Enter');
  await expectPage(page, 'library', 'Knowledge Library', 'Memory');
  await expect(page.getByRole('main')).toBeFocused();
  // The focus indicator is visible on a tab.
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  expect(outline).toBe('solid');
});

test('the open Memory PR count shows on the Memory destination and on its tab', async ({ page }) => {
  await page.route('**/api/**', (route) => {
    if (route.request().headers().authorization !== 'Bearer synthetic-navigation-token') return route.fulfill({ status: 401, json: { error: 'Sign in.' } });
    if (!new URL(route.request().url()).pathname.endsWith('/state')) return route.fulfill({ status: 404, json: { error: 'Not in this fixture.' } });
    return route.fulfill({ json: {
      sources: [], discoveries: [], events: [], demo: false, role: 'reviewer', actor: 'Synthetic reviewer', kinds: ['policy'], model: null,
      changes: [{ id: 'chg', sourceId: 'missing', status: 'review required', affected: [] }],
    } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#library');
  await page.getByLabel('Access token').fill('synthetic-navigation-token');
  await page.getByRole('button', { name: 'Open workspace' }).click();
  await expectPage(page, 'library', 'Knowledge Library', 'Memory');
  await expect(primary(page).getByRole('link', { name: 'Memory 1 open review', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Memory pages' }).getByRole('link', { name: 'Memory PR 1 open', exact: true })).toBeVisible();
  // At phone width the count stays on the drawer's Memory destination.
  await page.setViewportSize({ width: 390, height: 664 });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(primary(page).getByRole('link', { name: 'Memory 1 open review', exact: true }).locator('.nav-count')).toBeVisible();
});

for (const width of [320, 390]) {
  test(`tabs scroll on their own without page overflow at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 664 });
    for (const [hash, name, section] of routes) {
      await page.goto(`/#${hash}`);
      await expectPage(page, hash, name, section);
      expect(await scrollWidth(page), hash).toBeLessThanOrEqual(width);
      if (!section) continue;
      const tabs = page.getByRole('navigation', { name: `${section} pages` });
      // The current tab is fully visible within the tab row and every tab is a 44 px target.
      const current = await tabs.locator('[aria-current="page"]').boundingBox();
      const row = await tabs.locator('ul').boundingBox();
      expect(current.x, hash).toBeGreaterThanOrEqual(row.x - 0.5);
      expect(current.x + current.width, hash).toBeLessThanOrEqual(row.x + row.width + 0.5);
      const heights = await tabs.getByRole('link').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
      expect(Math.min(...heights), hash).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(primary(page).getByRole('link')).toHaveCount(3);
    for (const link of await primary(page).getByRole('link').all()) {
      await expect(link).toBeInViewport({ ratio: 1 });
      expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    // The last page was Decision Preflight, so Memory opens its first page.
    await primary(page).getByRole('link', { name: /^Memory/ }).click();
    await expectPage(page, 'library', 'Knowledge Library', 'Memory');
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('main')).toBeFocused();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
  });
}

const demoEnv = (database) => ({
  DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
  PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
});

test('PRISM mode shows exactly four destinations for every identity and keeps every earlier hash', async ({ page }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  test.skip(!database, 'Requires a local restricted PRISM database.');
  const store = createPrismStore(database);
  const server = createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [width, height] of [[1440, 900], [390, 664]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${base}/#prism`);
      for (const role of ['Procurement Buyer', 'Independent Reviewer', 'Production Planner']) {
        await page.getByRole('button', { name: `Continue as ${role}` }).click();
        // Each identity still lands on its sharing page.
        await expect(page.getByRole('heading', { level: 1, name: 'Privacy Control Center' })).toBeVisible();
        await expect(page).toHaveTitle('Privacy Control Center · Neural Nexus');
        const menu = page.getByRole('button', { name: 'Menu', exact: true });
        if (await menu.isVisible()) await menu.click();
        await expect(primary(page).getByRole('link')).toHaveText(['Briefing', new RegExp(`^Memory${countSuffix}$`), 'Discover', 'Sharing'], { useInnerText: true });
        await expect(destination(page, 'Sharing')).toHaveAttribute('aria-current', 'page');
        await expect(destination(page, 'Sharing')).toHaveAttribute('href', '#prism');
        if (await menu.isVisible()) await page.keyboard.press('Escape');
        for (const [hash, name, section] of routes) {
          await page.goto(`${base}/#${hash}`);
          await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
          if (section) await expect(page.getByRole('navigation', { name: `${section} pages` }).locator('[aria-current="page"]')).toHaveAttribute('href', `#${hash}`);
          expect(await scrollWidth(page), `${role} ${hash}`).toBeLessThanOrEqual(width);
        }
        await openPage(page, 'Sharing');
        await expect(page.getByRole('heading', { level: 1, name: 'Privacy Control Center' })).toBeVisible();
        await page.getByRole('button', { name: 'Sign out' }).click();
        await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
      }
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
