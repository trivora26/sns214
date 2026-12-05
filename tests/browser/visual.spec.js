import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { openPage } from './navigation.js';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';

// Visual redesign (C-5, wave 1): knowledge map, change-to-impact lineage, overflow,
// accessible names, CSP-safe markup and identity isolation of drawn state.

const at = '2026-12-01T10:00:00.000Z';
const record = (id, title, dependencies = [], kind = 'decision') => ({
  id, title, kind, project: 'Synthetic', dependencies, status: 'active', current: `${id}-v1`,
  versions: [{ id: `${id}-v1`, number: 1, at, by: 'Synthetic author', origin: 'Synthetic fixture', hash: 'a'.repeat(64), text: `${title} synthetic text.` }],
});
const workspace = (sources, changes = []) => ({
  sources, changes, discoveries: [], events: [], demo: false, role: 'reviewer', actor: 'Synthetic reviewer', kinds: ['decision', 'policy'], model: null,
});

async function openMocked(page, state) {
  await page.route('**/api/**', (route) => {
    const auth = route.request().headers().authorization;
    if (auth !== 'Bearer synthetic-visual-token') return route.fulfill({ status: 401, json: { error: 'Sign in.' } });
    if (new URL(route.request().url()).pathname.endsWith('/state')) return route.fulfill({ json: state });
    return route.fulfill({ status: 404, json: { error: 'Not in this fixture.' } });
  });
  await page.goto('/#overview');
  await page.getByLabel('Access token').fill('synthetic-visual-token');
  await page.getByRole('button', { name: 'Open workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Briefing', level: 1 })).toBeVisible();
}

// The Briefing keeps the knowledge map behind one control below the stream.
const showMap = async (page) => {
  const control = page.getByRole('button', { name: 'Show map' });
  await expect(control).toHaveAttribute('aria-expanded', 'false');
  await control.click();
  await expect(page.getByRole('button', { name: 'Hide map' })).toHaveAttribute('aria-expanded', 'true');
};
const noInlineStyle = (page) => page.evaluate(() => document.querySelectorAll('[style]').length);
const scrollWidth = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const duplicateNames = (page) => page.evaluate(() => {
  const seen = new Map();
  for (const element of document.querySelectorAll('main a[href], main button')) {
    if (!element.checkVisibility()) continue;
    const name = (element.getAttribute('aria-label') ?? element.textContent).replace(/\s+/g, ' ').trim();
    seen.set(name, (seen.get(name) ?? 0) + 1);
  }
  return [...seen].filter(([, count]) => count > 1).map(([name]) => name);
});

test('knowledge map says so when the vault has no sources, and draws nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMocked(page, workspace([]));
  await showMap(page);
  const map = page.locator('.overview-map');
  await expect(map.getByText('No sources to map yet')).toBeVisible();
  await expect(map.locator('svg.map-svg')).toHaveCount(0);
  await expect(map.locator('[role="img"]')).toHaveCount(0);
  expect(await noInlineStyle(page)).toBe(0);
});

test('knowledge map with sources but no links names them and draws no graph', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMocked(page, workspace([record('s1', 'Synthetic standard one', [], 'policy'), record('s2', 'Synthetic standard two', [], 'policy')]));
  await showMap(page);
  const map = page.locator('.overview-map');
  await expect(map.getByText(/No dependency links are recorded between these 2 sources/)).toBeVisible();
  await expect(map.getByText('Synthetic standard two')).toBeVisible();
  await expect(map.locator('svg.map-svg')).toHaveCount(0);
});

test('knowledge map draws pending impact first, with a text equivalent, an omitted count and no inline style', async ({ page }) => {
  // 30 sources: a chain of four with a pending change at its root, 26 unlinked.
  const sources = [
    record('root', 'Synthetic root policy', [], 'policy'),
    record('a', 'Synthetic decision A', ['root']),
    record('b', 'Synthetic runbook B', ['root'], 'runbook'),
    record('c', 'Synthetic project C', ['a', 'b'], 'project'),
    ...Array.from({ length: 26 }, (_, index) => record(`u${index}`, `Synthetic loose note ${index + 1}`, [], 'policy')),
  ];
  sources[0].versions.push({ ...sources[0].versions[0], id: 'root-v2', number: 2, text: 'Changed synthetic text.' });
  const change = {
    id: 'chg', sourceId: 'root', status: 'review required', base: 'root-v1', proposed: 'root-v2', by: 'Synthetic author', at,
    delta: { kind: 'content', removed: [{ quote: 'Synthetic root policy synthetic text.' }], added: [{ quote: 'Changed synthetic text.' }] },
    affected: [
      { sourceId: 'a', path: ['root', 'a'], status: 'review required', base: 'a-v1' },
      { sourceId: 'b', path: ['root', 'b'], status: 'review required', base: 'b-v1' },
      { sourceId: 'c', path: ['root', 'a', 'c'], status: 'review required', base: 'c-v1' },
    ],
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMocked(page, workspace(sources, [change]));
  await showMap(page);
  const map = page.locator('.overview-map');
  const drawing = map.getByRole('img');
  await expect(drawing).toBeVisible();
  await expect(drawing).toHaveAttribute('aria-label', /4 linked sources.*1 pending change reaches 3 records\. 20 sources not linked\. 6 omitted\./);
  await expect(map.locator('svg .node')).toHaveCount(4);
  await expect(map.locator('svg .node-changed')).toHaveCount(1);
  await expect(map.locator('svg .node-affected')).toHaveCount(3);
  await expect(map.locator('svg.map-svg path.edge')).toHaveCount(4);
  await expect(map.locator('svg.map-svg path.edge-pending')).toHaveCount(3);
  await expect(map.getByText('Showing 24 of 30 sources; 6 omitted, pending and affected records first.')).toBeVisible();
  // The list equivalent is in the accessibility tree at desktop width.
  await expect(map.locator('.map-list li')).toHaveCount(4);
  await expect(map.locator('.map-list')).toContainText('Synthetic project C');
  await expect(map.locator('.map-list')).toContainText('Depends on Synthetic decision A, Synthetic runbook B');
  // Attention first, then the map.
  const order = await page.evaluate(() => {
    const attention = document.querySelector('.overview-attention');
    const drawn = document.querySelector('.overview-map');
    return attention.compareDocumentPosition(drawn) & Node.DOCUMENT_POSITION_FOLLOWING;
  });
  expect(order).toBeTruthy();
  await expect(page.locator('.panel').filter({ hasText: 'Needs your attention' })).toHaveCount(1);
  await expect(page.locator('.overview-attention .panel')).toHaveCount(0);
  expect(await noInlineStyle(page)).toBe(0);
  expect(await duplicateNames(page)).toEqual([]);
  // Nothing from map nodes may claim the names of navigation destinations.
  await expect(map.locator('svg.map-svg')).not.toContainText(/Ask Nexus|Decision Preflight/);

  // Below 768 px the list replaces the drawing.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(map.locator('.map-canvas')).toBeHidden();
  await expect(map.locator('.map-list')).toBeVisible();
  await expect(map.locator('.map-list')).toContainText('Changed, awaiting review');
  await expect(page.getByRole('button', { name: 'Inspect impact for Synthetic root policy' })).toBeInViewport();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(390);
});

test('legacy demo shows four linked records, names three unlinked, and Knowledge CI draws change-to-impact lineage', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await showMap(page);
  const map = page.locator('.overview-map');
  await expect(map.locator('svg .node')).toHaveCount(4);
  const unlinked = map.locator('.map-unlinked');
  for (const title of ['Alpha · Identity incident review', 'Beta · Session renewal stalls', 'Data retention standard']) {
    await expect(unlinked.getByText(title, { exact: true })).toBeVisible();
  }
  await expect(map.locator('svg.map-svg')).not.toContainText('Alpha');
  // Edges run dependency -> dependent: the policy is in the first column.
  const columns = await map.locator('svg .node').evaluateAll((nodes) => nodes.map((node) => [node.querySelector('title').textContent.split(':')[0], Number(node.querySelector('rect').getAttribute('x'))]));
  const x = Object.fromEntries(columns);
  expect(x['Production retry policy']).toBeLessThan(x['Decision A · Deployment retries']);
  expect(x['Decision A · Deployment retries']).toBeLessThan(x['Project C · Rollout recommendation']);

  await page.getByRole('button', { name: 'Simulate policy update' }).click();
  await expect(page.getByRole('heading', { name: 'Knowledge CI' })).toBeVisible();
  await expect(page.locator('.version-header')).toContainText('Version 1');
  await expect(page.locator('.version-header')).toContainText('Version 2');
  await expect(page.locator('.diff-old del.word-out')).toHaveText(['five.']);
  await expect(page.locator('.diff-new ins.word-in')).toHaveText(['now', 'two.']);
  const lineage = page.locator('figure.lineage');
  const drawing = lineage.getByRole('img');
  await expect(drawing).toHaveAttribute('aria-label', /^Production retry policy changed\. Records that need review: Decision A · Deployment retries \(direct link\); Runbook B · Deployment recovery \(direct link\); Project C · Rollout recommendation \(2 links away\)\.$/);
  const wide = lineage.locator('svg.lineage-wide');
  await expect(wide).toBeVisible();
  await expect(wide.locator('.node')).toHaveCount(4);
  await expect(wide.locator('.node-root')).toContainText('Production retry policy');
  await expect(wide.locator('path.edge-pending')).toHaveCount(3);
  // Drawings carry titles only, never quoted evidence or version labels.
  for (const svg of [wide, lineage.locator('svg.lineage-narrow')]) {
    const text = await svg.textContent();
    expect(text).not.toMatch(/retry limit|five|two\.|\bv1\b|\bv2\b/);
  }
  // Order: what changed, then the drawing, then the review action, then per-record detail.
  const order = await page.evaluate(() => ['.ci-what', '.ci-reach', '.ci-decide', '.ci-records'].map((selector) => document.querySelector(selector)?.getBoundingClientRect().top));
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  await expect(page.locator('.ci-decide').getByRole('button', { name: 'Review Memory PR' })).toBeVisible();
  for (const title of ['Decision A · Deployment retries', 'Runbook B · Deployment recovery', 'Project C · Rollout recommendation']) {
    await expect(page.locator('details.impact-node summary').filter({ hasText: title })).toHaveCount(1);
  }
  expect(await noInlineStyle(page)).toBe(0);
  expect(await duplicateNames(page)).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(lineage.locator('svg.lineage-narrow')).toBeVisible();
  await expect(wide).toBeHidden();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(390);
  await page.request.post('/api/demo/reset', { headers: { 'X-Nexus-Request': '1' } });
});

for (const width of [320, 390, 1440]) {
  test(`legacy overview and Knowledge CI do not overflow at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Briefing', level: 1 })).toBeVisible();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
    await page.getByRole('button', { name: 'Simulate policy update' }).click();
    await expect(page.getByRole('heading', { name: 'Knowledge CI' })).toBeVisible();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
    await page.goto('/#overview');
    await expect(page.getByRole('heading', { name: 'Briefing', level: 1 })).toBeVisible();
    await expect(page.locator('.overview-attention').getByRole('button', { name: /^Inspect impact for/ })).toBeInViewport();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
    expect(await noInlineStyle(page)).toBe(0);
    await page.request.post('/api/demo/reset', { headers: { 'X-Nexus-Request': '1' } });
  });
}

const demoEnv = (database) => ({
  DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
  PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
});

test('role selection and sharing carry the boundary illustration without overflow at 320, 390 and 1440 px', async ({ page }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  test.skip(!database, 'Requires a local restricted PRISM database.');
  const store = createPrismStore(database);
  const server = createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/`;
  try {
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(new URL('/#prism', base).href);
      await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
      await expect(page.locator('input')).toHaveCount(0);
      const figure = page.locator('.role-art figure.boundary-figure');
      await expect(figure.getByText(/^Illustration of the sharing boundary/)).toBeVisible();
      await expect(figure.locator('.bstep')).toHaveCount(4);
      await expect(page.locator('.role-row')).toHaveCount(3);
      await expect(page.locator('.role-row .button.primary')).toHaveCount(0);
      await expect(page.getByText(/Synthetic demonstration/)).toBeVisible();
      expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
      expect(await noInlineStyle(page)).toBe(0);
      expect(await duplicateNames(page)).toEqual([]);
      await page.getByRole('button', { name: 'Continue as Production Planner' }).click();
      await expect(page.getByRole('heading', { name: 'Privacy Control Center' })).toBeVisible();
      await expect(page.locator('.boundary-section figure.boundary-figure .bstep')).toHaveCount(4);
      // At every width the explanation is one step away, behind "About this view"; it must open, not just exist.
      await expect(page.locator('.boundary-section .bstep').first()).toBeHidden();
      await page.locator('.boundary-section summary', { hasText: 'About this view' }).click();
      for (const step of await page.locator('.boundary-section .bstep').all()) await expect(step).toBeVisible();
      await expect(page.getByText('No released packages available.')).toBeVisible();
      expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
      expect(await noInlineStyle(page)).toBe(0);
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(page.getByRole('heading', { name: 'NEURAL NEXUS' })).toBeVisible();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});

test('switching identity in one tab leaves no title, ID or reason of the previous identity anywhere in the DOM', async ({ page }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  test.skip(!database, 'Requires a local restricted PRISM database.');
  const store = createPrismStore(database);
  const server = createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/`;
  const run = randomUUID().slice(-8);
  const upstream = `Buyer supplier ledger ${run}`;
  const dependent = `Buyer allocation plan ${run}`;
  const reason = `Buyer-only reason ${run}`;
  const navigate = (label) => openPage(page, label);
  const signIn = async (role) => {
    await page.getByRole('button', { name: `Continue as ${role}` }).click();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  };
  const addSource = async (title, dependency) => {
    await navigate('Knowledge Library');
    await page.getByRole('button', { name: 'Add source' }).click();
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Or paste source text').fill(`Synthetic ${title} text with price 424242.`);
    if (dependency) {
      await page.getByText('Link evidence dependencies').click();
      await page.getByRole('dialog').getByLabel(dependency).check();
    }
    await page.getByRole('button', { name: 'Ingest source' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  };
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(new URL('/#prism', base).href);
    await signIn('Procurement Buyer');
    await addSource(upstream);
    await addSource(dependent, upstream);
    // Collect the buyer's record and version IDs from the rendered page.
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-action^="versions:"], [data-action^="ingest:"]')]
      .map((element) => element.dataset.action.split(':')[1]));
    expect(ids.length).toBeGreaterThanOrEqual(2);
    await navigate('Sharing');
    await page.getByRole('button', { name: 'New release' }).click();
    await page.getByLabel('Recipient department').selectOption('production');
    await page.getByLabel('Private source').selectOption({ label: upstream });
    await page.getByLabel('Component', { exact: true }).selectOption('BRACKET-12');
    await page.getByLabel('Delay (days)').fill('4');
    await page.getByLabel('Schedule impact').selectOption('possible');
    await page.getByLabel('Expires at (local time)').fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16));
    await page.getByLabel('Reason for sharing (optional)').fill(reason);
    await page.getByRole('button', { name: 'Propose release' }).click();
    await expect(page.getByText('Disclosure pending.')).toBeVisible();
    const releaseIds = await page.evaluate(() => [
      ...[...document.querySelectorAll('[data-prism-action]')].map((element) => element.dataset.prismAction.split(':')[1]),
      ...[...document.querySelectorAll('.release [data-action^="evidence:"]')].flatMap((element) => element.dataset.action.split(':').slice(1, 3)),
    ]);
    expect(releaseIds.length).toBeGreaterThanOrEqual(2);
    await navigate('Briefing');
    await expect(page.locator('.overview-map svg .node')).toHaveCount(2);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn('Independent Reviewer');
    const card = page.getByRole('article').filter({ hasText: reason });
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm approval' }).click();
    await expect(card.getByText('approved · delivery-planning', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn('Production Planner');
    await expect(page.getByRole('heading', { name: 'Delivery update from procurement' })).toBeVisible();

    const leaks = [upstream, dependent, reason, run, '424242', ...ids, ...releaseIds];
    for (const view of ['Sharing', 'Briefing', 'Knowledge Library', 'Knowledge CI', 'Knowledge Timeline']) {
      await navigate(view);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const html = await page.evaluate(() => document.documentElement.outerHTML);
      for (const value of leaks) expect(html, `${view} must not contain ${value}`).not.toContain(value);
      expect(await noInlineStyle(page)).toBe(0);
    }
    // The recipient's own map is drawn from its own vault only.
    await navigate('Briefing');
    await expect(page.locator('.overview-map svg')).toHaveCount(0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
