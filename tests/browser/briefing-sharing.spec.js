import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';

// Visual-first wave A: the Briefing stream is drawn only from recorded data, and the
// Sharing tracks give a recipient nothing about the source.

const at = '2026-12-01T10:00:00.000Z';
const later = '2026-12-01T11:00:00.000Z';
const version = (id, number, text) => ({ id, number, at, by: 'Synthetic author', origin: 'Synthetic fixture', hash: String(number).repeat(64), text });
const record = (id, title, dependencies = [], kind = 'decision', project = 'Synthetic') => ({
  id, title, kind, project, dependencies, status: 'active', current: `${id}-v1`, versions: [version(`${id}-v1`, 1, `${title} synthetic text.`)],
});
const workspace = (sources, changes = [], discoveries = [], events = []) => ({
  sources, changes, discoveries, events, demo: false, role: 'reviewer', actor: 'Synthetic reviewer', kinds: ['decision', 'policy'], model: null,
});
const noInlineStyle = (page) => page.evaluate(() => document.querySelectorAll('[style]').length);
const scrollWidth = (page) => page.evaluate(() => document.documentElement.scrollWidth);

async function openMocked(page, state) {
  await page.route('**/api/**', (route) => {
    if (route.request().headers().authorization !== 'Bearer synthetic-visual-token') return route.fulfill({ status: 401, json: { error: 'Sign in.' } });
    if (new URL(route.request().url()).pathname.endsWith('/state')) return route.fulfill({ json: state });
    return route.fulfill({ status: 404, json: { error: 'Not in this fixture.' } });
  });
  await page.goto('/#overview');
  await page.getByLabel('Access token').fill('synthetic-visual-token');
  await page.getByRole('button', { name: 'Open workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Briefing', level: 1 })).toBeVisible();
}

test('the Briefing stream draws nothing when nothing is recorded', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMocked(page, workspace([]));
  const stream = page.locator('section.stream');
  await expect(stream.getByText('Nothing recorded yet.')).toBeVisible();
  await expect(stream.locator('.stream-item')).toHaveCount(0);
  await expect(stream.locator('.sheet, .fanout, .track, .match-shape')).toHaveCount(0);
  expect(await noInlineStyle(page)).toBe(0);
});

test('the Briefing stream is built from the recorded change, discovery and events, and opens each record', async ({ page }) => {
  const root = record('root', 'Synthetic supplier commitment', [], 'policy');
  root.versions.push(version('root-v2', 2, 'Lead time is eight weeks from order.'));
  root.versions[0].text = 'Lead time is six weeks from order.';
  const sources = [
    root,
    record('a', 'Synthetic retrofit decision', ['root']),
    record('c', 'Synthetic retrofit schedule', ['a'], 'project'),
    record('loose', 'Synthetic loose note', [], 'policy'),
    record('issue', 'Synthetic current issue', [], 'issue', 'Line 4'),
    record('incident', 'Synthetic past incident', [], 'incident', 'Line 2'),
  ];
  const change = {
    id: 'chg', sourceId: 'root', status: 'review required', base: 'root-v1', proposed: 'root-v2', by: 'Synthetic author', at: later,
    delta: { kind: 'content', removed: [], added: [] },
    affected: [
      { sourceId: 'a', path: ['root', 'a'], status: 'review required', base: 'a-v1' },
      { sourceId: 'c', path: ['root', 'a', 'c'], status: 'review required', base: 'c-v1' },
    ],
  };
  const discovery = { id: 'disc', issue: 'issue', incident: 'incident', issueVersion: 'issue-v1', incidentVersion: 'incident-v1', at,
    evidence: { quote: 'Synthetic quote.', overlap: ['supplier', 'lead', 'slipped'], start: 0, end: 16 }, feedback: null };
  const events = [
    { id: 'e2', at, actor: 'Synthetic author', action: 'Source added', sourceId: 'loose' },
    { id: 'e3', at, actor: 'Synthetic author', action: 'Source added', sourceId: 'missing-record' },
  ];
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMocked(page, workspace(sources, [change], [discovery], events));
  const stream = page.locator('section.stream');
  await expect(stream.locator('.stream-item')).toHaveCount(3);

  // Change: the changed words of the recorded versions, and only the recorded fan-out.
  const changed = stream.locator('.change-shape');
  await expect(changed.locator('del.word-out')).toHaveText(['six']);
  await expect(changed.locator('ins.word-in')).toHaveText(['eight']);
  await expect(changed.getByText('v1 → v2')).toBeVisible();
  await expect(changed.locator('.fanout .sheet-title')).toHaveText(['Synthetic retrofit decision', 'Synthetic retrofit schedule']);
  await expect(changed.locator('.fanout li li .sheet-title')).toHaveText(['Synthetic retrofit schedule']);
  await expect(changed.locator('.fanout')).not.toContainText('Synthetic loose note');
  await expect(changed.locator('.fan-pending')).toHaveCount(1);

  // Rediscovery: two sheets joined only by the recorded shared words.
  const match = stream.locator('.match-shape');
  await expect(match.locator('.shared-words li')).toHaveText(['supplier', 'lead', 'slipped']);
  await expect(match.getByText('possible match · not a verified cause')).toBeVisible();
  await expect(match.locator('.sheet-title')).toHaveText(['Synthetic current issue', 'Synthetic past incident']);

  // Events: a missing record draws nothing.
  await expect(stream.locator('.sheet-row .sheet-title')).toHaveText(['Synthetic loose note']);

  // The lead change sets its recorded dependencies beside it, and nothing unlinked.
  const trace = page.locator('.overview-trace');
  await expect(trace.getByRole('heading', { name: 'Change reaches 2 records' })).toBeVisible();
  await expect(trace.locator('.trace-link')).toHaveText(['Synthetic retrofit decision', 'Synthetic retrofit schedule']);
  await expect(trace.locator('li span')).toHaveText(['Decision · Direct link', 'Project · Through Synthetic retrofit decision']);
  await expect(trace).not.toContainText('Synthetic loose note');

  // Every sheet opens its evidence or the change.
  const actions = await stream.locator('button.sheet').evaluateAll((items) => items.map((item) => item.dataset.action));
  expect(actions.length).toBe(6);
  for (const action of actions) expect(action).toMatch(/^(evidence|change):/);
  expect(await noInlineStyle(page)).toBe(0);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await scrollWidth(page), `Briefing at ${width}`).toBeLessThanOrEqual(width);
  }
  await changed.getByRole('button', { name: 'Open change for Synthetic supplier commitment' }).click();
  await expect(page.getByRole('heading', { name: 'Knowledge CI', level: 1 })).toBeVisible();
});

const demoEnv = (database) => ({
  DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
  PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
});

test('release tracks: the owner sees source, fields, approval and state; the recipient DOM holds nothing about the source; no overflow', async ({ page, playwright }) => {
  test.setTimeout(90_000);
  const database = process.env.TEST_PRISM_DATABASE_URL;
  test.skip(!database, 'Requires a local restricted PRISM database.');
  const store = createPrismStore(database);
  const server = createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const run = randomUUID().slice(-8);
  const title = `Synthetic supplier ledger ${run}`;
  const reason = `Synthetic owner reason ${run}`;
  const headers = { 'X-Nexus-Request': '1' };
  const as = async (identity) => (await (await page.request.post(`${base}/api/session`, { data: { identity }, headers })).json()).session;
  try {
    const buyer = await as('buyer');
    const ingest = await (await page.request.post(`${base}/api/ingest`, { headers: { ...headers, 'X-Nexus-Session': buyer },
      data: { title, project: 'Synthetic', kind: 'report', text: `Synthetic ledger ${run}. Price 515151.` } })).json();
    const source = ingest.source;
    const propose = async (component) => (await (await page.request.post(`${base}/api/prism/disclosures`, { headers: { ...headers, 'X-Nexus-Session': buyer }, data: {
      sourceId: source.id, recipientDepartment: 'production', purpose: 'delivery-planning', expiresAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      fields: { component, delayDays: 9, scheduleImpact: 'possible', mitigation: 'planned' }, reason } })).json()).id;
    const approved = await propose('BRACKET-12');
    const pendingId = await propose('PUMP-7');
    const reviewer = await as('reviewer');
    expect((await page.request.post(`${base}/api/prism/disclosures/${approved}/review`, { headers: { ...headers, 'X-Nexus-Session': reviewer }, data: { outcome: 'approved' } })).ok()).toBeTruthy();
    for (const session of [buyer, reviewer]) await page.request.delete(`${base}/api/session`, { headers: { ...headers, 'X-Nexus-Session': session } });
    await page.context().clearCookies();

    const signIn = async (role) => {
      await page.goto(`${base}/#prism`);
      await page.getByRole('button', { name: `Continue as ${role}` }).click();
      await expect(page.getByRole('heading', { name: 'Privacy Control Center' })).toBeVisible();
    };
    // Owner reviewer: one track per release, state as line style and text, actions on the track.
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn('Independent Reviewer');
    const live = page.getByRole('article').filter({ hasText: 'approved · delivery-planning' });
    await expect(live.locator('.track.line-live')).toHaveCount(1);
    await expect(live.locator('.step-source .sheet-title')).toHaveText(title);
    await expect(live.locator('.step-fields dd')).toHaveText(['BRACKET-12', '9', 'possible', 'planned']);
    await expect(live.locator('.step-gate')).toContainText('reviewer');
    await expect(live.locator('.step-recipient')).toContainText('Live · until');
    await expect(live.locator('.step-recipient').getByRole('button', { name: 'Revoke', exact: true })).toBeVisible();
    const waiting = page.getByRole('article').filter({ hasText: 'pending · delivery-planning' });
    await expect(waiting.locator('.track.line-pending')).toHaveCount(1);
    await expect(waiting.locator('.step-gate').getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    await expect(waiting.locator('.step-gate').getByRole('button', { name: 'Reject', exact: true })).toBeVisible();
    await expect(waiting.locator('.step-recipient')).toContainText('Not released');
    await page.getByRole('button', { name: 'Sign out' }).click();

    // Recipient: released fields, origin, approval and expiry only.
    await signIn('Production Planner');
    const leaks = [title, run, reason, '515151', source.id, source.current, ...source.versions.map((entry) => entry.hash), approved, pendingId];
    for (const hash of ['prism', 'overview']) {
      await page.goto(`${base}/#${hash}`);
      await expect(page.locator('main .track')).toHaveCount(1);
      await expect(page.locator('main .track .step-fields dd')).toHaveText(['BRACKET-12', '9', 'possible', 'planned']);
      await expect(page.locator('main .track .step-origin')).toContainText('Procurement');
      await expect(page.locator('main .track .step-source')).toHaveCount(0);
      const html = await page.evaluate(() => document.documentElement.outerHTML);
      for (const value of leaks) expect(html, `${hash} must not contain ${value}`).not.toContain(value);
    }

    // No overflow and no inline style for any identity at phone and desktop widths.
    for (const role of ['Procurement Buyer', 'Independent Reviewer', 'Production Planner']) {
      await page.getByRole('button', { name: 'Sign out' }).click();
      await signIn(role);
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        for (const hash of ['prism', 'overview']) {
          await page.goto(`${base}/#${hash}`);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await expect(page.locator('main .track').first()).toBeVisible();
          expect(await scrollWidth(page), `${role} ${hash} ${width}`).toBeLessThanOrEqual(width);
          expect(await noInlineStyle(page)).toBe(0);
        }
      }
    }

    // A recipient's Briefing sets the live release beside the lead, and drops it once revoked.
    await page.goto(`${base}/#overview`);
    const lead = page.locator('.overview-lead .overview-release');
    await expect(lead.getByRole('heading', { name: 'Approved delivery update' })).toBeVisible();
    await expect(lead.locator('dd')).toHaveText(['BRACKET-12', '9', 'possible', 'planned']);
    const other = await playwright.request.newContext({ baseURL: base });
    const { session } = await (await other.post('/api/session', { data: { identity: 'reviewer' }, headers })).json();
    expect((await other.post(`/api/prism/disclosures/${approved}/revoke`, { headers: { ...headers, 'X-Nexus-Session': session }, data: {} })).ok()).toBeTruthy();
    await other.dispose();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('.overview-release')).toHaveCount(0);
    await expect(page.locator('main .track')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('BRACKET-12');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});

test('Memory reads a record beside the index: versions and recorded links, without losing the filter', async ({ page }) => {
  const root = record('root', 'Synthetic supplier commitment', [], 'policy');
  root.versions.push(version('root-v2', 2, 'Synthetic proposed wording.'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMocked(page, workspace([root, record('a', 'Synthetic retrofit decision', ['root'])]));
  await page.goto('/#library');
  const pane = page.getByRole('region', { name: 'Reading pane' });
  await expect(pane.locator('.record-heading')).toHaveText('Synthetic supplier commitment');
  await expect(pane.locator('.record-text')).toHaveText('Synthetic supplier commitment synthetic text.');
  await pane.getByLabel('Version shown').selectOption('root-v2');
  await expect(pane.locator('.record-text')).toHaveText('Synthetic proposed wording.');
  await expect(pane.getByLabel('Version shown')).toBeFocused();
  await page.getByLabel('Find a source').fill('synthetic');
  await pane.getByText('Recorded relationships').click();
  await pane.getByRole('button', { name: 'Show linked record Synthetic retrofit decision' }).click();
  await expect(pane.locator('.record-heading')).toHaveText('Synthetic retrofit decision');
  await expect(page.locator('.record-open[aria-current="true"]')).toHaveText('Synthetic retrofit decision');
  await expect(page.getByLabel('Find a source')).toHaveValue('synthetic');
  expect(await noInlineStyle(page)).toBe(0);
  expect(await scrollWidth(page)).toBeLessThanOrEqual(1440);
});
