// The real screens against the real server and PostgreSQL. Only the language model
// is mocked: every mocked text starts with "Mock" so no capture can pass for a real run.
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server.js';
import { createPrismStore } from '../../src/prism-store.js';
import { simulate } from '../../src/court/providers.js';

const database = process.env.TEST_PRISM_DATABASE_URL;
const shots = process.env.COURT_SHOTS;

function mockModel(failures) {
  return async (_url, { body }) => {
    const { messages } = JSON.parse(body);
    const schema = JSON.parse(messages[0].content.split('\n').at(-1)).fields;
    const task = schema.position ? { kind: 'submission', actor: schema.actor.value }
      : schema.decision ? { kind: 'assessment', actor: schema.actor.value }
        : { kind: schema.point ? 'challenge' : 'response', actor: schema.from.value, counterpart: schema.to.value, round: schema.round.value };
    const context = JSON.parse(messages[1].content.split('\n')[1]);
    const reply = (value) => new Response(JSON.stringify({ message: { content: JSON.stringify(value) } }), { headers: { 'Content-Type': 'application/json' } });
    const { title } = context.brief;
    if (title.includes('supplier alerts') && failures.has(task.actor)) return reply({ malformed: true });
    const value = simulate(task, context);
    const role = task.actor.replaceAll('_', ' ');
    if (task.kind === 'submission') {
      if (task.actor === 'opposition') value.position = 'oppose';
      value.arguments[0].text = `Mock argument from the ${role}: the delivery record supports a staged change.`;
      value.assumptions = [`Mock assumption: the planner reads the update daily.`];
      value.counterarguments = ['Mock counterargument: a manual note could be enough.'];
      value.recommendation = `Mock recommendation from the ${role}.`;
      if (task.actor === 'security_officer') {
        value.securityReview.threats = [
          { surface: 'Planner access', finding: `Mock check of who reads the output: ${context.brief.objective}`.slice(0, 400), evidenceRefs: [] },
          { surface: 'Release contents', finding: `Mock check of what is released: ${context.brief.expectedOutcome}`.slice(0, 400), evidenceRefs: [] },
        ];
        value.securityReview.notAssessed = ['Mock: nothing was really assessed.'];
        if (title.includes('share token')) {
          value.securityReview.disposition = 'risks_identified';
          value.risks = [{ category: 'privacy', severity: 'critical', text: 'Mock: a bearer token would cross the department boundary.' }];
        }
      }
    } else if (task.kind === 'challenge') value.point = 'Mock challenge: which record supports that timing?';
    else if (task.kind === 'response') value.reply = 'Mock reply: the attached delivery record, and nothing beyond it.';
    else {
      value.evidenceSummary = `Mock ${role} summary of the attached record.`;
      value.strongestFor = `Mock case for, as the ${role} sees it.`;
      value.strongestAgainst = `Mock case against, as the ${role} sees it.`;
      value.nextAction = 'Mock next action.';
      if (title.includes('delivery notice')) value.conditions = [{ text: 'Mock condition: record one staged delivery notice.', verification: 'staging record' }];
    }
    return reply(value);
  };
}

test('Court runs from registration to organizational memory on the real server', async ({ page }) => {
  test.skip(!database, 'Requires a local restricted PRISM database.');
  test.skip(Boolean(process.env.DEMO_BASE_URL), 'The mocked model cannot serve a hosted build.');
  test.setTimeout(120_000);
  const failures = new Set(['technical_judge']);
  const store = createPrismStore(database);
  const server = createApp({
    DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
    PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
    COURT_ENABLED: 'true', COURT_OLLAMA_ENABLED: 'true', COURT_HOURLY_LIMIT: '2000',
  }, store, { fetch: mockModel(failures) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/`;
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (/Content Security Policy/i.test(message.text())) errors.push(message.text()); });

  const go = (hash) => page.goto(new URL(`/${hash}`, base).href);
  const signIn = async (role) => {
    const out = page.getByRole('button', { name: /Sign out/ });
    if (await out.count()) await out.click();
    await page.getByRole('button', { name: `Continue as ${role}` }).click();
    await expect(page.getByRole('button', { name: /Sign out/ })).toBeVisible();
  };
  const tab = (name) => page.getByRole('navigation', { name: 'Case rooms' }).getByRole('link', { name }).click();
  const heading = (name) => page.getByRole('heading', { level: 1, name });
  const capture = async (name) => {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} at ${width}`).toBeLessThanOrEqual(width);
      if (shots) {
        mkdirSync(shots, { recursive: true });
        // CSSOM, not an injected stylesheet: the page's CSP blocks inline styles.
        await page.evaluate(() => document.querySelector('#toast')?.style.setProperty('visibility', 'hidden'));
        await page.screenshot({ path: join(shots, `${name}-${width}.png`), fullPage: true, animations: 'disabled', caret: 'initial' });
        await page.evaluate(() => document.querySelector('#toast')?.style.removeProperty('visibility'));
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  const register = async (title, proposal = 'Send the planner a staged delivery update when a supplier date moves.') => {
    await go('#court');
    await page.getByRole('button', { name: 'Register case' }).first().click();
    await page.getByLabel('Case title').fill(title);
    await page.getByLabel('Proposal description').fill(proposal);
    await page.getByLabel('Objective').fill('Planner learns about supplier delivery delays quickly.');
    await page.getByLabel('Expected outcome').fill('A released delivery update reaches the planner.');
    await page.getByLabel('Constraints').fill('Only approved delivery fields leave procurement.');
    await page.getByLabel(/Supplier delivery record/).check();
    await page.locator('[data-court-form="register"] button[type="submit"]').click();
    await expect(heading(title)).toBeVisible();
  };
  const runToVerdict = async (label) => {
    await page.getByRole('button', { name: 'Run to verdict' }).click();
    await expect(page.locator('.court-case-header')).toContainText(label, { timeout: 30_000 });
  };

  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await go('#overview');
    await signIn('Procurement Buyer');
    await go('#library');
    await page.getByRole('button', { name: 'Add source' }).first().click();
    await page.getByLabel('Title').fill('Supplier delivery record');
    await page.getByLabel('Or paste source text').fill('The supplier moved the BRACKET-12 delivery date by six days. The planner needs the revised delivery date.');
    await page.getByRole('button', { name: 'Ingest source' }).click();
    await expect(page.getByRole('heading', { name: 'Supplier delivery record' })).toBeVisible();

    // Approval with a condition: the proposer can run it but cannot attest or close it.
    await register('Staged delivery notice');
    await runToVerdict('Awaiting closure');
    await capture('01-case-room');
    await tab('Debate');
    await expect(page.locator('.court-role-btn')).toHaveCount(10);
    await expect(page.locator('.court-exchange').first()).toContainText('Mock challenge');
    await capture('02-debate');
    await tab('Judicial Chamber');
    await expect(page.locator('.court-judge-card')).toHaveCount(3);
    await capture('03-judicial-chamber');
    await tab('Verdict');
    await expect(page.locator('.court-verdict-seal')).toContainText('Approved with conditions');
    await expect(page.getByText('No work is authorized until a reviewer closes this case.')).toBeVisible();
    await capture('04-verdict');
    await tab('Enforcement Station');
    await expect(page.getByRole('button', { name: 'Close case and authorize tasks' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Submit condition attestation' })).toHaveCount(0);
    const caseUrl = page.url();

    await signIn('Independent Reviewer');
    await page.goto(caseUrl);
    await expect(page.locator('.court-stop-banner')).toBeVisible();
    await capture('05-enforcement-blocked');
    await page.getByLabel('Reference ID or URI').fill('Mock staging record 7');
    await page.getByLabel('Attestation summary').fill('Mock: one staged delivery notice was reviewed.');
    await page.getByRole('button', { name: 'Submit condition attestation' }).click();
    await page.getByLabel('Closing note').fill('Mock closing note: verdict and evidence reviewed.');
    await page.getByLabel(/I read the attached sources/).check();
    await page.getByRole('button', { name: 'Close case and authorize tasks' }).click();
    await expect(page.getByText(/^Closed by /).first()).toBeVisible();
    await capture('06-enforcement-closed');
    await tab('Verdict');
    await page.getByRole('button', { name: 'Read the memory record' }).click();
    await expect(page.getByRole('dialog')).toContainText('Court record');
    await expect(page.getByRole('dialog')).toContainText('not independently verified');
    await page.getByRole('dialog').getByRole('button', { name: /Close/ }).first().click();

    // Critical risk: rejected, labelled as such in the register and in memory.
    await signIn('Procurement Buyer');
    await register('Cross-department share token', 'Issue one bearer token so another department can open procurement delivery files directly.');
    await runToVerdict('Rejected, not approved');
    await tab('Verdict');
    await expect(page.locator('.court-verdict-seal.is-rejected')).toContainText('One critical risk rejects the case.');
    await capture('07-verdict-rejected');
    await tab('History & Lineage');
    await expect(page.getByText('Reopening unavailable')).toBeVisible();
    await capture('08-history');

    // A judge that returns nothing usable: no verdict, then retry runs only that judge.
    await register('Planner supplier alerts', 'Email the planner a weekly digest listing every supplier whose promised date changed.');
    await runToVerdict('Incomplete');
    await tab('Verdict');
    await expect(page.getByText('No official verdict — case incomplete')).toBeVisible();
    await expect(page.locator('.court-verdict-seal')).toHaveCount(0);
    await tab('Case Room');
    await expect(page.getByRole('button', { name: 'Retry failed roles' })).toBeVisible();
    await capture('09-incomplete');
    failures.clear();
    await page.getByRole('button', { name: 'Retry failed roles' }).click();
    await runToVerdict('Awaiting closure');

    await go('#court');
    await expect(page.locator('.court-docket-item')).toHaveCount(3);
    await capture('10-briefing');
    await go('#court/past');
    await expect(page.locator('.court-register li')).toHaveCount(2);
    await capture('11-past-decisions');

    // The record is retrievable beside the source it rested on, and says what it is.
    await go('#ask');
    await page.getByLabel('Your question').fill('What did we decide about the supplier delivery date notice?');
    await page.getByRole('button', { name: 'Search evidence' }).click();
    await expect(page.locator('.citation').filter({ hasText: 'Court record · written by AI roles' }).first()).toBeVisible();
    await expect(page.locator('.citation').filter({ hasText: 'The supplier moved' }).first()).toBeVisible();
    await capture('12-ask-with-court-record');

    await signIn('Production Planner');
    await go('#court');
    await expect(page.getByRole('button', { name: 'Register case' })).toHaveCount(0);
    await expect(page.locator('.court-docket-item')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
