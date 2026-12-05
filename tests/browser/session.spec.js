import { test, expect } from '@playwright/test';

const identity = (name) => ({
  sources: [], changes: [], discoveries: [], events: [], demo: false,
  role: 'reviewer', actor: name, kinds: ['policy'], model: null,
});

test('clears private answers and rejects late replies after switching accounts in one tab', async ({ page }) => {
  await page.addInitScript(() => {
    window.latePrivateAnswerPainted = false;
    new MutationObserver(() => {
      if (document.body?.textContent.includes('Organization A late private answer.')) window.latePrivateAnswerPainted = true;
    }).observe(document, { childList: true, subtree: true, characterData: true });
    const original = window.fetch.bind(window);
    window.fetch = (input, options) => typeof options?.body === 'string' && options.body.includes('late private question')
      ? original(input, { ...options, signal: undefined })
      : original(input, options);
  });
  const keyA = 'synthetic-workspace-a-acceptance';
  const keyB = 'synthetic-workspace-b-acceptance';
  let startLate;
  const requestStarted = new Promise((resolve) => { startLate = resolve; });
  let releaseLate;
  const deliverLate = new Promise((resolve) => { releaseLate = resolve; });
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const auth = request.headers().authorization;
    const workspace = auth === `Bearer ${keyA}` ? 'Organization A' : auth === `Bearer ${keyB}` ? 'Organization B' : null;
    if (!workspace) return route.fulfill({ status: 401, json: { error: 'Sign in.' } });
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/state')) return route.fulfill({ json: identity(workspace) });
    if (path.endsWith('/preflight')) {
      return route.fulfill({ json: {
        open: [], evidence: [{ current: true, sourceId: 'policy', versionId: 'first', quote: `${workspace} private preflight.`, title: 'Private policy' }],
      } });
    }
    const question = request.postDataJSON().query;
    if (question === 'late private question') {
      startLate();
      await deliverLate;
      return route.fulfill({ json: { mode: 'extractive', answer: 'Organization A late private answer.' } });
    }
    return route.fulfill({ json: { mode: 'extractive', answer: `${workspace} private answer.` } });
  });
  const login = async (token) => {
    await page.getByLabel('Access token').fill(token);
    await page.getByRole('button', { name: 'Open workspace' }).click();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  };
  const ask = async (question) => {
    await page.getByLabel('Your question').fill(question);
    await page.getByRole('button', { name: 'Search evidence' }).click();
  };
  try {
    await page.goto('/');
    await login(keyA);
    await page.getByRole('link', { name: 'Decision Preflight' }).click();
    await page.getByLabel('Proposed decision').fill('Private draft from A');
    await page.getByRole('button', { name: 'Check proposal' }).click();
    await expect(page.getByText('Organization A private preflight.')).toBeVisible();
    await page.getByRole('link', { name: 'Ask Nexus' }).click();
    await ask('first private question');
    await expect(page.getByText('Organization A private answer.')).toBeVisible();
    await ask('late private question');
    await requestStarted;
    await page.getByRole('button', { name: 'Sign out' }).click();
    await login(keyB);
    await expect(page.getByText('Organization A private answer.')).toHaveCount(0);
    const lateResponse = page.waitForResponse((response) => response.request().postData()?.includes('late private question'));
    releaseLate();
    await lateResponse;
    await ask('question for B');
    await expect(page.getByText('Organization B private answer.')).toBeVisible();
    await expect(page.getByText('Organization A late private answer.')).toHaveCount(0);
    expect(await page.evaluate(() => window.latePrivateAnswerPainted)).toBe(false);
    await page.getByRole('link', { name: 'Decision Preflight' }).click();
    await expect(page.getByLabel('Proposed decision')).toHaveValue('');
    await expect(page.getByText('Organization A private preflight.')).toHaveCount(0);
  } finally {
    releaseLate();
  }
});

test('invalidates earlier Ask and Preflight results after approving a Memory PR', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, options) => typeof options?.body === 'string' && options.body.includes('late approval query')
      ? original(input, { ...options, signal: undefined })
      : original(input, options);
  });
  let started;
  const oldResultsRequested = new Promise((resolve) => { started = resolve; });
  let deliver;
  const approvalFinished = new Promise((resolve) => { deliver = resolve; });
  await page.route('**/api/ask', async (route) => {
    if (!route.request().postData()?.includes('late approval query')) return route.continue();
    started();
    await approvalFinished;
    return route.fulfill({ json: { mode: 'extractive', answer: 'Late superseded evidence.' } });
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Ask Nexus' }).click();
  await page.getByLabel('Your question').fill('What is the current production retry limit?');
  await page.getByRole('button', { name: 'Search evidence' }).click();
  await expect(page.getByText('Production retry limit is five.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Decision Preflight' }).click();
  await page.getByLabel('Proposed decision').fill('Keep five retries for the next production rollout.');
  await page.getByRole('button', { name: 'Check proposal' }).click();
  await expect(page.getByRole('heading', { name: 'Evidence briefing' })).toBeVisible();
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await page.getByRole('button', { name: 'Simulate policy update' }).click();
  await expect(page.getByRole('heading', { name: 'Knowledge CI' })).toBeVisible();
  await page.getByRole('link', { name: 'Ask Nexus' }).click();
  await page.getByLabel('Your question').fill('late approval query');
  await page.getByRole('button', { name: 'Search evidence' }).click();
  await oldResultsRequested;
  await page.getByRole('link', { name: 'Knowledge CI' }).click();
  await page.getByRole('button', { name: 'Review Memory PR' }).click();
  for (const name of ['Decision A', 'Runbook B', 'Project C']) {
    const group = page.getByRole('group', { name: new RegExp(name) });
    await group.getByLabel('Disposition').selectOption('updated');
    const revision = group.getByLabel('Revised guidance');
    await revision.fill((await revision.inputValue()).replaceAll('five', 'two'));
  }
  await page.getByLabel('Review rationale').fill('Revalidated the decisions using the current evidence.');
  await page.getByRole('button', { name: 'Approve and apply' }).click();
  await page.getByRole('button', { name: 'Confirm approval' }).click();
  await expect(page.getByText('Approved guidance is now current.')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('link', { name: 'Ask Nexus' }).click();
  const lateReply = page.waitForResponse((response) => response.request().postData()?.includes('late approval query'));
  deliver();
  await lateReply;
  await expect(page.getByText('Production retry limit is five.', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Late superseded evidence.')).toHaveCount(0);
  await page.getByRole('link', { name: 'Decision Preflight' }).click();
  await expect(page.getByRole('heading', { name: 'Evidence briefing' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ask Nexus' }).click();
  await page.getByLabel('Your question').fill('What is the current production retry limit?');
  await page.getByRole('button', { name: 'Search evidence' }).click();
  await expect(page.getByText('Production retry limit is now two.', { exact: true })).toBeVisible();
});

test('a real restricted-PostgreSQL browser session switches between two tenant accounts', async ({ page }) => {
  const database = process.env.TEST_DATABASE_URL;
  test.skip(!database, 'Set TEST_DATABASE_URL to a disposable restricted PostgreSQL connection.');
  const [{ once }, { randomUUID, randomBytes, createHash }, { createApp }, { createStore }] = await Promise.all([
    import('node:events'), import('node:crypto'), import('../../src/server.js'), import('../../src/store.js'),
  ]);
  const suffix = randomUUID();
  const users = ['A', 'B'].map((name) => {
    const token = randomBytes(32).toString('hex');
    return { id: `Private workspace ${name}`, token, tokenHash: createHash('sha256').update(token).digest('hex'),
      workspace: `browser-${name}-${suffix}`, role: 'reviewer' };
  });
  const store = createStore(database);
  const server = createApp({
    DEMO_MODE: 'false', DATABASE_URL: database,
    NEXUS_ACCOUNTS: JSON.stringify(users.map(({ token, ...account }) => account)),
  }, store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  let release;
  try {
    const sourceTexts = ['Lantern reserve is eleven units.', 'Lantern reserve is eighty units.'];
    for (const [index, user] of users.entries()) {
      const response = await page.request.post(`${base}/api/ingest`, {
        headers: { Authorization: `Bearer ${user.token}`, 'X-Nexus-Request': '1' },
        data: { title: 'Lantern reserve policy', kind: 'policy', text: sourceTexts[index] },
      });
      expect(response.status()).toBe(200);
    }
    await page.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.fetch = (input, options) => typeof options?.body === 'string' && options.body.includes('Supplied late Lantern')
        ? original(input, { ...options, signal: undefined }) : original(input, options);
    });
    let captured;
    const replyCaptured = new Promise((resolve) => { captured = resolve; });
    const hold = new Promise((resolve) => { release = resolve; });
    await page.route('**/api/ask', async (route) => {
      if (!route.request().postData()?.includes('Supplied late Lantern')) return route.continue();
      const reply = await route.fetch();
      expect(reply.status()).toBe(200);
      expect((await reply.json()).citations[0].quote).toBe(sourceTexts[0]);
      captured();
      await hold;
      return route.fulfill({ response: reply });
    });
    const login = async (user) => {
      await page.getByLabel('Access token').fill(user.token);
      await page.getByRole('button', { name: 'Open workspace' }).click();
      await page.getByLabel('Your question').waitFor();
    };
    const ask = async (query) => {
      await page.getByLabel('Your question').fill(query);
      await page.getByRole('button', { name: 'Search evidence' }).click();
    };
    await page.goto(`${base}/#ask`);
    await login(users[0]);
    await ask('What is the Lantern reserve?');
    await expect(page.getByText(sourceTexts[0], { exact: true })).toBeVisible();
    await ask('Supplied late Lantern reserve');
    await replyCaptured;
    await page.getByRole('button', { name: 'Sign out' }).click();
    await login(users[1]);
    await expect(page.getByText(sourceTexts[0], { exact: true })).toHaveCount(0);
    const drained = page.waitForResponse((response) => response.request().postData()?.includes('Supplied late Lantern'));
    release();
    await drained;
    await ask('What is the Lantern reserve?');
    await expect(page.getByText(sourceTexts[1], { exact: true })).toBeVisible();
    await expect(page.getByText(sourceTexts[0], { exact: true })).toHaveCount(0);
  } finally {
    release?.();
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
