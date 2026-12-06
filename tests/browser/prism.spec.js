import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { openPage } from './navigation.js';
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
      const navigate = (label) => openPage(page, label);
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

      const sharingReason = `Owner-only reason ${run.slice(-6)}`;
      await navigate('Sharing');
      // The proposal form is secondary: one control opens it.
      await expect(page.getByLabel('Recipient department')).toBeHidden();
      await page.getByRole('button', { name: 'New release' }).click();
      await page.getByLabel('Recipient department').selectOption('production');
      await page.getByLabel('Private source').selectOption({ label: title });
      await page.getByLabel('Component', { exact: true }).selectOption('BRACKET-12');
      await page.getByLabel('Delay (days)').fill('6');
      await page.getByLabel('Schedule impact').selectOption('confirmed');
      await page.getByLabel('Expires at (local time)').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
      await page.getByLabel('Reason for sharing (optional)').fill(sharingReason);
      await page.getByRole('button', { name: 'Propose release' }).click();
      await expect(outgoing.getByText('pending · delivery-planning', { exact: false })).toBeVisible();
      await expect(outgoing.getByText(`Reason for sharing: ${sharingReason}`)).toBeVisible();
      await expect(outgoing.getByText('v1', { exact: true })).toBeVisible();
      await expect(outgoing.getByText('Expires within 24 hours')).toBeVisible();
      await expect(outgoing.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);

      await signOut();
      await signIn(reviewer);
      await expect(outgoing.getByText(`Reason for sharing: ${sharingReason}`)).toBeVisible();
      await expect(outgoing.getByText('v1', { exact: true })).toBeVisible();
      await outgoing.getByRole('button', { name: 'Approve', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm approval' }).click();
      await expect(outgoing.getByText('approved · delivery-planning', { exact: false })).toBeVisible();
      await expect(outgoing.getByText('Expires within 24 hours')).toHaveCount(0);
      await signOut();
      await signIn(planner);
      await expect(page.getByRole('heading', { name: 'Delivery update from procurement' })).toBeVisible();
      await expect(page.getByText('Private procurement ledger')).toHaveCount(0);
      await expect(page.getByText('987654')).toHaveCount(0);
      await expect(page.getByText(sharingReason)).toHaveCount(0);
      await assertWidth();
      await navigate('Ask Nexus');
      await page.getByLabel('Search scope').selectOption('released');
      await page.getByLabel('Your question').fill('What is the BRACKET-12 delivery delay?');
      await page.getByRole('button', { name: 'Search evidence' }).click();
      await expect(page.getByText(/delay 6 days/)).toBeVisible();
      await page.getByRole('button', { name: /Approved delivery package/ }).click();
      await expect(page.getByRole('dialog')).toContainText('Released by procurement');
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await navigate('Sharing');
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
    await openPage(page, 'Decision Preflight');
    await page.getByLabel('Proposed decision').fill('Private buyer draft');
    await openPage(page, 'Ask Nexus');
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
    await openPage(page, 'Ask Nexus');
    await expect(page.getByText('Buyer private answer.')).toHaveCount(0);
    await expect(page.getByText('Buyer private late answer.')).toHaveCount(0);
    expect(await page.evaluate(() => window.latePainted)).toBe(false);
    await openPage(page, 'Decision Preflight');
    await expect(page.getByLabel('Proposed decision')).toHaveValue('');
    await openPage(page, 'Knowledge Library');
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

test('pending disclosure card shows honest reviewer context and warnings only when established', async ({ page }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  const hosted = process.env.PRISM_PREVIEW_APP;
  test.skip(!database && !hosted, 'Requires a local restricted PRISM database or an isolated hosted preview.');
  test.skip(Boolean(process.env.DEMO_BASE_URL) && !hosted, 'The legacy demo serves a separate test suite.');
  if (hosted) test.setTimeout(120_000);
  const store = hosted ? undefined : createPrismStore(database);
  const server = hosted ? undefined : createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  if (server) await once(server, 'listening');
  const base = hosted ?? `http://127.0.0.1:${server.address().port}/`;
  const title = `Pending context ledger ${randomUUID().slice(-8)}`;
  try {
    await page.goto(new URL('/#prism', base).href);
    const signIn = async (role) => {
      await page.getByRole('button', { name: `Continue as ${role}` }).click();
      await expect(page.getByRole('heading', { name: 'Privacy Control Center' })).toBeVisible();
    };
    const navigate = (label) => openPage(page, label);
    const outgoing = page.getByRole('article').filter({ has: page.getByRole('heading', { name: `${title} → production` }) });

    await signIn('Procurement Buyer');
    await navigate('Knowledge Library');
    await page.getByRole('button', { name: 'Add source' }).click();
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Or paste source text').fill('Initial supplier schedule for PUMP-7.');
    await page.getByRole('button', { name: 'Ingest source' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();

    await navigate('Sharing');
    await page.getByRole('button', { name: 'New release' }).click();
    await page.getByLabel('Recipient department').selectOption('production');
    await page.getByLabel('Private source').selectOption({ label: title });
    await page.getByLabel('Component', { exact: true }).selectOption('PUMP-7');
    await page.getByLabel('Delay (days)').fill('3');
    await page.getByLabel('Schedule impact').selectOption('possible');
    await page.getByLabel('Expires at (local time)').fill(new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 16));
    await page.getByRole('button', { name: 'Propose release' }).click();
    await expect(outgoing.getByText('pending · delivery-planning', { exact: false })).toBeVisible();
    await expect(outgoing.getByText('v1', { exact: true })).toBeVisible();
    await expect(outgoing.locator('.notice')).toHaveCount(0);

    // Opening a Memory PR on the source must surface the under-review warning on the pending card.
    await navigate('Knowledge Library');
    await page.getByRole('article').filter({ has: page.getByRole('heading', { name: title }) })
      .getByRole('button', { name: title, exact: true }).click();
    await page.locator('#record-detail').getByRole('button', { name: 'New version' }).click();
    await page.getByLabel('Or paste source text').fill('Updated supplier schedule for PUMP-7.');
    await page.getByRole('button', { name: 'Propose version' }).click();
    await expect(page.getByRole('heading', { name: 'Knowledge CI' })).toBeVisible();

    await navigate('Sharing');
    await expect(outgoing.getByText('Source is under review')).toBeVisible();
    await expect(outgoing.getByText('Expires within 24 hours')).toHaveCount(0);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await store?.close();
  }
});

test('overview surfaces pending releases, Memory PR names only releases approval invalidates, read-only defaults to approved packages, and repeat Ask after revocation gives no reason', async ({ page, browser }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  const hosted = process.env.PRISM_PREVIEW_APP;
  test.skip(!database && !hosted, 'Requires a local restricted PRISM database or an isolated hosted preview.');
  test.skip(Boolean(process.env.DEMO_BASE_URL) && !hosted, 'The legacy demo serves a separate test suite.');
  // A long journey: slower CI runners need more than the default 30 s.
  test.setTimeout(hosted ? 120_000 : 90_000);
  const run = randomUUID().slice(-8);
  const store = hosted ? undefined : createPrismStore(database);
  const server = hosted ? undefined : createApp(demoEnv(database), store).listen(0, '127.0.0.1');
  if (server) await once(server, 'listening');
  const base = hosted ?? `http://127.0.0.1:${server.address().port}/`;
  const sourceA = `Supplier schedule ${run}`;
  const sourceB = `Dependent plan ${run}`;
  const expiry = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 16);
  const signIn = async (target, role) => {
    await target.getByRole('button', { name: `Continue as ${role}` }).click();
    await expect(target.getByRole('button', { name: 'Sign out' })).toBeVisible();
  };
  const navigate = (target, label) => openPage(target, label);
  const proposeRelease = async (target, sourceTitle, component, delay) => {
    await navigate(target, 'Sharing');
    await target.getByRole('button', { name: 'New release' }).click();
    await target.getByLabel('Recipient department').selectOption('production');
    await target.getByLabel('Private source').selectOption({ label: sourceTitle });
    await target.getByLabel('Component', { exact: true }).selectOption(component);
    await target.getByLabel('Delay (days)').fill(String(delay));
    await target.getByLabel('Schedule impact').selectOption('confirmed');
    await target.getByLabel('Expires at (local time)').fill(expiry);
    await target.getByRole('button', { name: 'Propose release' }).click();
    await expect(target.getByText('Disclosure pending.')).toBeVisible();
  };

  let secondContext;
  try {
    await page.goto(new URL('/#prism', base).href);
    await signIn(page, 'Procurement Buyer');

    // Add Source A and dependent Source B.
    await navigate(page, 'Knowledge Library');
    await page.getByRole('button', { name: 'Add source' }).click();
    await page.getByLabel('Title').fill(sourceA);
    await page.getByLabel('Or paste source text').fill('Initial supplier schedule for BRACKET-12.');
    await page.getByRole('button', { name: 'Ingest source' }).click();
    await expect(page.getByRole('heading', { name: sourceA })).toBeVisible();

    await navigate(page, 'Knowledge Library');
    await page.getByRole('button', { name: 'Add source' }).click();
    await page.getByLabel('Title').fill(sourceB);
    await page.getByLabel('Or paste source text').fill('Assembly schedule depends on supplier schedule.');
    await page.getByText('Link evidence dependencies').click();
    await page.getByLabel(sourceA).check();
    await page.getByRole('button', { name: 'Ingest source' }).click();
    await expect(page.getByRole('heading', { name: sourceB })).toBeVisible();

    // Propose releases:
    // 1) Source A -> BRACKET-12 (will be approved)
    // 2) Source A -> PUMP-7 (left pending)
    // 3) Source A -> VALVE-4 (will be revoked, so approval must NOT claim it will be invalidated)
    // 4) Source B -> BRACKET-12 (will be approved; depends on disposition)
    await proposeRelease(page, sourceA, 'BRACKET-12', 6);
    await proposeRelease(page, sourceA, 'PUMP-7', 4);
    await proposeRelease(page, sourceA, 'VALVE-4', 2);
    await proposeRelease(page, sourceB, 'BRACKET-12', 5);

    // J2: Buyer sees pending releases in Overview "Needs your attention" and can click straight to sharing.
    await navigate(page, 'Briefing');
    const attentionPanel = page.locator('.panel').filter({ has: page.getByRole('heading', { name: 'Needs your attention' }) });
    await expect(attentionPanel.getByText('No reviews are waiting.')).toHaveCount(0);
    await expect(attentionPanel.getByText(`${sourceA} → Production`).first()).toBeVisible();
    await attentionPanel.getByRole('link', { name: 'Open sharing' }).first().click();
    await expect(page.getByRole('heading', { name: 'Privacy Control Center' })).toBeVisible();

    // Reviewer approves #1 (Source A BRACKET-12) and #4 (Source B BRACKET-12), revokes #3 (Source A VALVE-4), leaves #2 pending.
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, 'Independent Reviewer');
    const actOnCard = async (headingName, component, action, confirmLabel) => {
      const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: headingName }) })
        .filter({ hasText: component }).filter({ hasText: 'pending · delivery-planning' });
      await card.getByRole('button', { name: action, exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: confirmLabel }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    };
    await actOnCard(`${sourceA} → production`, 'BRACKET-12', 'Approve', 'Confirm approval');
    await actOnCard(`${sourceB} → production`, 'BRACKET-12', 'Approve', 'Confirm approval');
    await actOnCard(`${sourceA} → production`, 'VALVE-4', 'Revoke', 'Confirm revocation');

    // J2: Reviewer still sees pending PUMP-7 release on Overview, then clears on identity switch to Planner.
    await navigate(page, 'Briefing');
    await expect(attentionPanel.getByText('No reviews are waiting.')).toHaveCount(0);
    await expect(attentionPanel.getByText('PUMP-7 · Release proposal · Waiting for your decision.')).toBeVisible();
    await expect(attentionPanel.getByText('VALVE-4')).toHaveCount(0);

    // J7: Planner (read-only) overview points to approved packages and Ask defaults to approved packages.
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, 'Production Planner');
    await navigate(page, 'Briefing');
    await expect(attentionPanel.getByText(`${sourceA} → Production`)).toHaveCount(0);
    await expect(attentionPanel.getByRole('link', { name: 'Open approved packages' })).toBeVisible();
    await expect(attentionPanel.getByRole('link', { name: 'Open Knowledge Library' })).toHaveCount(0);
    await attentionPanel.getByRole('link', { name: 'Open approved packages' }).click();
    await expect(page.getByRole('heading', { name: 'Released packages' })).toBeVisible();

    await navigate(page, 'Ask Nexus');
    await expect(page.getByLabel('Search scope')).toHaveValue('released');
    await page.getByLabel('Your question').fill('What is the BRACKET-12 delivery delay?');
    await page.getByRole('button', { name: 'Search evidence' }).click();
    await expect(page.getByText(/delay 6 days/)).toBeVisible();

    // Ask an unrelated question that never showed a package on this page -> clear empty message, no "no longer available".
    await page.getByLabel('Your question').fill('What is the VALVE-4 delivery delay?');
    await page.getByRole('button', { name: 'Search evidence' }).click();
    await expect(page.getByText('No approved package currently answers this')).toBeVisible();
    await expect(page.getByText('no longer available')).toHaveCount(0);

    // J3 + J4: In a separate browser context, Buyer proposes a new version of Source A, then Reviewer inspects Memory PR and approves.
    secondContext = await browser.newContext();
    const reviewerPage = await secondContext.newPage();
    await reviewerPage.goto(new URL('/#prism', base).href);
    await signIn(reviewerPage, 'Procurement Buyer');
    await navigate(reviewerPage, 'Knowledge Library');
    await reviewerPage.getByRole('article').filter({ has: reviewerPage.getByRole('heading', { name: sourceA }) })
      .getByRole('button', { name: sourceA, exact: true }).click();
    await reviewerPage.locator('#record-detail').getByRole('button', { name: 'New version' }).click();
    await reviewerPage.getByLabel('Or paste source text').fill('Revised supplier schedule for BRACKET-12.');
    await reviewerPage.getByRole('button', { name: 'Propose version' }).click();
    await expect(reviewerPage.getByRole('heading', { name: 'Knowledge CI' })).toBeVisible();

    await reviewerPage.getByRole('button', { name: 'Sign out' }).click();
    await signIn(reviewerPage, 'Independent Reviewer');
    await openPage(reviewerPage, 'Memory PR');
    await expect(reviewerPage.getByText('Releases affected by approval')).toBeVisible();
    await expect(reviewerPage.getByText(`${sourceA} → Production (BRACKET-12, approved)`)).toBeVisible();
    await expect(reviewerPage.getByText(`${sourceA} → Production (PUMP-7, pending)`)).toBeVisible();
    await expect(reviewerPage.getByText('VALVE-4')).toHaveCount(0);

    await reviewerPage.getByRole('button', { name: 'Review Memory PR' }).click();
    const reviewDialog = reviewerPage.getByRole('dialog');
    const groupB = reviewDialog.getByRole('group', { name: sourceB });
    await groupB.getByLabel('Disposition').selectOption('confirmed valid');
    await reviewDialog.getByLabel('Review rationale').fill('Checked supplier and dependent plan.');
    await reviewDialog.getByRole('button', { name: 'Approve and apply' }).click();

    // Before confirmation with Confirmed valid: Source B release is NOT listed; Source A approved & pending ARE listed; revoked VALVE-4 is NOT.
    const invalidations = reviewDialog.locator('.confirm-invalidations');
    await expect(invalidations).toBeVisible();
    await expect(invalidations).toContainText(`${sourceA} → Production (BRACKET-12, approved)`);
    await expect(invalidations).toContainText(`${sourceA} → Production (PUMP-7, pending)`);
    await expect(invalidations).not.toContainText(sourceB);
    await expect(invalidations).not.toContainText('VALVE-4');

    // Go back, change Source B to Disputed -> now Source B release IS listed before confirmation.
    await reviewDialog.getByRole('button', { name: 'Back' }).click();
    await groupB.getByLabel('Disposition').selectOption('disputed');
    await reviewDialog.getByRole('button', { name: 'Approve and apply' }).click();
    await expect(invalidations).toContainText(`${sourceA} → Production (BRACKET-12, approved)`);
    await expect(invalidations).toContainText(`${sourceA} → Production (PUMP-7, pending)`);
    await expect(invalidations).toContainText(`${sourceB} → Production (BRACKET-12, approved)`);
    await expect(invalidations).not.toContainText('VALVE-4');

    await reviewDialog.getByRole('button', { name: 'Confirm approval' }).click();
    await expect(reviewerPage.getByText('Approved guidance is now current.')).toBeVisible();

    // J4: Planner repeats the same BRACKET-12 question on the same page -> says no approved package + no longer available, and NEVER reveals why or shows unsent data.
    await page.getByLabel('Your question').fill('What is the BRACKET-12 delivery delay?');
    await page.getByRole('button', { name: 'Search evidence' }).click();
    const answerPanel = page.locator('.answer');
    await expect(answerPanel.getByText('No approved package currently answers this')).toBeVisible();
    await expect(answerPanel.getByText('no longer available')).toBeVisible();
    const answerText = await answerPanel.innerText();
    expect(answerText).not.toMatch(/revoked|expired|invalidated/i);
    expect(answerText).not.toMatch(/delay 6 days|delay 5 days/i);
  } finally {
    await secondContext?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    await store?.close();
  }
});
