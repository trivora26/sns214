// Ask Nexus against the seeded synthetic dataset, through the real interface.
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';
import { openPage } from './navigation.js';

const noEvidence = 'I could not find enough evidence for this question in the selected scope.';
const seed = fileURLToPath(new URL('../../scripts/seed-synthetic-demo.mjs', import.meta.url));

test('seeded questions are answered with the right value, citation, position and scope', async ({ page }) => {
  const database = process.env.TEST_PRISM_DATABASE_URL;
  test.skip(!database, 'Requires a local restricted PRISM database.');
  const store = createPrismStore(database);
  const server = createApp({ DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
    PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}` }, store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await promisify(execFile)(process.execPath, [seed], { env: { ...process.env, SEED_BASE_URL: base } });

    const signIn = async (identity) => {
      await page.getByRole('button', { name: `Continue as ${identity}` }).click();
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
      await openPage(page, 'Ask Nexus');
    };
    const ask = async (question, scope) => {
      await page.getByLabel('Your question').fill(question);
      await page.getByLabel('Search scope').selectOption(scope);
      // History applies to the vault only; approved packages hold current released facts.
      if (scope === 'released') await expect(page.getByLabel('Include historical versions')).toBeDisabled();
      else await expect(page.getByLabel('Include historical versions')).toBeEnabled();
      const reply = page.waitForResponse((response) => response.url().endsWith('/api/ask'));
      await page.getByRole('button', { name: 'Search evidence' }).click();
      const response = await reply;
      await expect(page.getByRole('heading', { level: 2, name: question })).toBeVisible();
      return { sent: response.request().postDataJSON(), result: await response.json() };
    };
    // The first citation quotes the expected sentence at its stored position.
    const expectVaultAnswer = async (question, title, quote) => {
      const { sent, result } = await ask(question, 'vault');
      expect(sent.purpose).toBeUndefined();
      const [first] = result.citations;
      expect([first.title, first.quote, first.current, first.scope]).toEqual([`[Synthetic] ${title}`, quote, true, undefined]);
      const version = await page.evaluate(async ([source, id]) => {
        const state = await (await fetch('/api/state')).json();
        return state.sources.find((entry) => entry.id === source).versions.find((entry) => entry.id === id);
      }, [first.sourceId, first.versionId]);
      expect(version.text.slice(first.start, first.end)).toBe(quote);
      await expect(page.locator('.answer')).toContainText(quote);
      await expect(page.locator('.answer')).toContainText(`[Synthetic] ${title}`);
      await expect(page.locator('.answer')).toContainText(`${first.sourceId} / ${first.versionId} / ${first.start}–${first.end}`);
      console.log(`vault | ${question} -> "${quote}" [${title}, v${first.number}, ${first.start}–${first.end}]`);
    };
    const expectAbstention = async (question, scope, who) => {
      const { result } = await ask(question, scope);
      expect(result).toEqual({ mode: 'abstained', citations: [], answer: noEvidence });
      // The approved-packages scope words an empty result differently on screen.
      await expect(page.locator('.answer')).toContainText(scope === 'released' ? 'No approved package currently answers this' : noEvidence);
      console.log(`${who} ${scope} | ${question} -> abstained`);
    };

    await page.goto(base);
    await signIn('Procurement Buyer');
    await expect(page.getByLabel('Your question')).toHaveAttribute('placeholder', 'What is the BRACKET-12 delivery delay?');
    await expectVaultAnswer(await page.getByLabel('Your question').getAttribute('placeholder'),
      'Delivery status update for BRACKET-12', 'BRACKET-12 delivery delay is two weeks.');
    // A proposed eight-week revision is open, so the current six weeks must be quoted.
    await expectVaultAnswer('What is the BRACKET-12 delivery lead time from purchase order?',
      'BRACKET-12 supplier delivery commitment', 'BRACKET-12 delivery lead time is six weeks from purchase order.');
    await expectVaultAnswer('What is the negotiated BRACKET-12 price per unit?',
      'Private negotiation memo', 'Negotiated BRACKET-12 price is 48 credits per unit.');
    await expectVaultAnswer('How many weeks after the purchase order is the receiving bay booked?',
      'Receiving runbook for BRACKET-12', 'Book the receiving bay five weeks after the purchase order and confirm the BRACKET-12 shipment slot with the supplier.');
    await expectAbstention('What is the current production retry limit?', 'vault', 'buyer');
    // A sample question runs the same search with one click.
    await page.getByRole('group', { name: 'Sample questions' }).getByRole('button', { name: 'What is the negotiated BRACKET-12 price per unit?' }).click();
    await expect(page.locator('.answer')).toContainText('Negotiated BRACKET-12 price is 48 credits per unit.');

    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn('Production Planner');
    const { sent, result } = await ask('What is the BRACKET-12 delivery delay?', 'released');
    expect(sent.purpose).toBe('delivery-planning');
    expect(result.citations).toHaveLength(1);
    const [released] = result.citations;
    const quote = 'Approved delivery schedule for BRACKET-12: delay 14 days, schedule impact possible, mitigation planned.';
    expect([released.quote, released.scope, released.title]).toEqual([quote, 'released', 'Approved delivery package · procurement']);
    expect(quote.slice(released.start, released.end)).toBe(quote);
    await expect(page.locator('.answer')).toContainText(quote);
    console.log(`planner released | delivery delay -> "${quote}" [${released.start}–${released.end}]`);
    await expectAbstention('What is the negotiated BRACKET-12 price per unit?', 'released', 'planner');
    await expectAbstention('What is the negotiated BRACKET-12 price per unit?', 'vault', 'planner');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
