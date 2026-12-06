// Ask Nexus evidence regressions, run through the real API, PRISM store and
// row-level security with made-up records. Adaption is faked; no model is called.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { empty, findEvidence, ingest, passages } from '../src/domain.js';
import { answer } from '../src/model.js';
import { createApp } from '../src/server.js';
import { createPrismStore } from '../src/prism-store.js';

const database = process.env.TEST_PRISM_DATABASE_URL;
const query = 'What is the current production retry limit?';
const noEvidence = {
  mode: 'abstained', citations: [], answer: 'I could not find enough evidence for this question in the selected scope.',
};
const policy = {
  title: '[Synthetic] Production retry policy', kind: 'policy',
  text: 'The production retry limit is 7 attempts. This limit applies to failed deployment requests.',
};

async function serve(t) {
  const calls = [];
  const adaptionFetch = async (_url, options) => {
    calls.push(JSON.parse(JSON.parse(options.body).input));
    const output = JSON.stringify({ sufficient: false, statements: [], uncertainty: 'The passages do not settle the question.' });
    return {
      ok: true, status: 200,
      json: async () => ({ output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: output }] }] }),
    };
  };
  const store = createPrismStore(database);
  const server = createApp({
    DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DATABASE_URL: database,
    PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'), PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`,
    ADAPTION_ENABLED: 'true', ADAPTION_SYNTHETIC_ONLY: 'true', ADAPTION_API_KEY: 'test-key', ADAPTION_MODEL_ID: 'test-model',
  }, store, { fetch: adaptionFetch }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await store.close(); });

  const send = async (client, path, body) => {
    const form = body instanceof FormData;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        'X-Nexus-Request': '1', ...(!form && { 'Content-Type': 'application/json' }),
        ...(client && { Cookie: client.cookie, 'X-Nexus-Session': client.session }),
      },
      body: form ? body : body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
  };
  const login = async (identity) => {
    const response = await send(undefined, 'session', { identity });
    assert.equal(response.status, 201, response.body.error);
    return { cookie: response.cookie.split(';')[0], session: response.body.session };
  };
  const ok = async (client, path, body) => {
    const response = await send(client, path, body);
    assert.equal(response.status, 200, response.body.error);
    return response.body;
  };
  const add = async (client, record) => (await ok(client, 'ingest', record)).source;
  // The same body the Ask page sends.
  const ask = (client, extra = {}) => ok(client, 'ask', { query, followup: '', history: false, useModel: false, ...extra });
  return { send, login, ok, add, ask, calls };
}

test('a value in the selected scope is retrieved from an uploaded document', { skip: !database }, async (t) => {
  const { login, ok, ask } = await serve(t);
  const buyer = await login('buyer');
  assert.deepEqual(await ask(buyer), noEvidence);

  const upload = new FormData();
  upload.set('file', new Blob([`# [Synthetic] Retry settings\n\n${policy.text}\n`]), 'retry.md');
  upload.set('metadata', JSON.stringify({ title: policy.title, kind: 'policy' }));
  const { source } = await ok(buyer, 'ingest', upload);

  const result = await ask(buyer);
  assert.equal(result.mode, 'extractive');
  const [first] = result.citations;
  assert.equal(first.quote, 'The production retry limit is 7 attempts.');
  assert.deepEqual([first.sourceId, first.versionId, first.current, first.versionStatus], [source.id, source.current, true, 'current']);
  const { version } = await ok(buyer, `sources/${source.id}/versions/${source.current}`);
  assert.equal(version.text.slice(first.start, first.end), first.quote);

  // The other scope holds typed delivery facts only.
  assert.deepEqual(await ask(buyer, { purpose: 'delivery-planning' }), noEvidence);
});

test('a value held only by another department is never returned', { skip: !database }, async (t) => {
  const { send, login, add, ask, calls } = await serve(t);
  const buyer = await login('buyer');
  const planner = await login('planner');
  const source = await add(buyer, policy);
  assert.match((await ask(buyer)).citations[0].quote, /limit is 7/);

  for (const extra of [{}, { history: true }, { useModel: true }, { purpose: 'delivery-planning' },
    { department: 'procurement' }, { followup: 'What is the production retry limit?' }]) {
    assert.deepEqual(await ask(planner, extra), noEvidence, JSON.stringify(extra));
  }
  assert.equal((await send(planner, `sources/${source.id}/versions/${source.current}`)).status, 404);
  assert.equal(calls.length, 0, 'nothing is sent to Adaption without evidence');
});

test('a value held only by a historical version needs the history option', { skip: !database }, async (t) => {
  const { login, ok, add, ask } = await serve(t);
  const buyer = await login('buyer');
  const reviewer = await login('reviewer');
  const source = await add(buyer, { ...policy, title: '[Synthetic] Deployment failure handling' });
  const { change } = await ok(buyer, 'ingest', {
    sourceId: source.id, text: 'Failed deployments are escalated to the on-call engineer.',
  });

  // An unreviewed revision does not displace the current text.
  assert.equal((await ask(buyer)).citations[0].current, true);
  await ok(reviewer, `changes/${change.id}/review`, { outcome: 'approved', note: 'Synthetic review.', actions: {} });

  assert.deepEqual(await ask(buyer), noEvidence);
  const [old] = (await ask(buyer, { history: true })).citations;
  assert.match(old.quote, /limit is 7/);
  assert.deepEqual([old.number, old.current, old.versionStatus], [1, false, 'historical']);
});

test('a value that does not exist is not answered', { skip: !database }, async (t) => {
  const { login, add, ask, calls } = await serve(t);
  const buyer = await login('buyer');
  await add(buyer, { title: '[Synthetic] Release calendar', kind: 'runbook', text: 'Production releases happen on Tuesdays.' });
  await add(buyer, { title: '[Synthetic] Parking rules', kind: 'report', text: 'The visitor parking limit is two hours.' });
  for (const extra of [{}, { history: true }, { useModel: true }]) {
    assert.deepEqual(await ask(buyer, extra), noEvidence, JSON.stringify(extra));
  }
  assert.equal(calls.length, 0);
});

// Pins a known recall gap of term matching, not a wanted answer. A passage about
// the question that uses other words ("capped") shares only "retry",
// below the two shared terms a longer question needs. Change this test only
// together with a deliberate change to retrieval.
test('a relevant passage sharing one term is readable but rejected by the match threshold', { skip: !database }, async (t) => {
  const { login, ok, add, ask } = await serve(t);
  const buyer = await login('buyer');
  await add(buyer, { title: '[Synthetic] Release handling', kind: 'runbook', text: 'Each retry loop is capped at 7.' });
  assert.deepEqual(await ask(buyer), noEvidence);
  assert.match((await ok(buyer, 'ask', { query: 'retry' })).citations[0].quote, /capped at 7/);
});

test('Adaption runs after retrieval: it widens the citations and cannot suppress them', { skip: !database }, async (t) => {
  const { login, add, ask, calls } = await serve(t);
  const buyer = await login('buyer');
  for (const number of [1, 2, 3, 4]) {
    await add(buyer, { title: `[Synthetic] Retry note ${number}`, kind: 'report', text: `Production retry limit note ${number}.` });
  }
  const plain = await ask(buyer);
  const explained = await ask(buyer, { useModel: true });
  assert.deepEqual([plain.mode, plain.citations.length, 'adaption' in plain], ['extractive', 3, false]);
  assert.deepEqual([explained.mode, explained.citations.length], ['extractive', 4]);
  assert.deepEqual(explained.citations.slice(0, 3), plain.citations);
  assert.equal(explained.adaption.status, 'abstained');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].evidence.map(({ quote }) => quote), explained.citations.map(({ quote }) => quote));
});

// Token-account deployments can have a selection model; PRISM never does.
test('a model that rejects retrieved passages says so in different words', async () => {
  const state = empty();
  ingest(state, { id: 'author', role: 'contributor' }, policy);
  const evidence = findEvidence(state, query);
  assert.ok(evidence.length);
  const result = await answer(query, evidence, { name: 'test-model', url: 'http://model.invalid' },
    async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '[]' } }] }) }));
  assert.deepEqual(result, { mode: 'abstained', citations: [], answer: 'The retrieved passages did not directly answer the question.' });
});

// A record held only in memory, for checks of extraction and matching.
function record(text, title = '[Synthetic] Notes') {
  const state = empty();
  ingest(state, { id: 'author', role: 'contributor' }, { title, kind: 'report', text });
  return state;
}
const quotes = (state, question = query, options) => findEvidence(state, question, options).map(({ quote }) => quote);

const reproduced = [
  ['a value after a line break', 'The production retry limit for failed\ndeployment requests is 7.',
    ['The production retry limit for failed\ndeployment requests is 7.']],
  ['a number opening a wrapped line', 'The production retry limit is\n7. Alerts follow.', ['The production retry limit is\n7.']],
  ['a Windows line break', 'The production retry limit is\r\n7 attempts.', ['The production retry limit is\r\n7 attempts.']],
  ['a decimal value', 'The production retry limit is 2.5 minutes.', ['The production retry limit is 2.5 minutes.']],
  ['an abbreviation before a value', 'The production retry limit is low, e.g. 2 attempts.',
    ['The production retry limit is low, e.g. 2 attempts.']],
  ['an abbreviation before a wide gap', 'The production retry limit is low, e.g.  2 attempts.',
    ['The production retry limit is low, e.g.  2 attempts.']],
  ['an abbreviation before a Windows line break', 'The production retry limit is low, e.g.\r\n two attempts.',
    ['The production retry limit is low, e.g.\r\n two attempts.']],
  ['a value in the following sentence', 'Production requests are retried. The limit is 7. Alerts follow.',
    ['Production requests are retried. The limit is 7.']],
  ['a camel-case setting', 'prod.retryLimit = 7', ['prod.retryLimit = 7']],
  ['settings for two environments', 'staging.retryLimit = 3\nprod.retryLimit = 7', ['prod.retryLimit = 7']],
  ['environment variables', 'PROD_RETRY_LIMIT=7\nSTAGING_RETRY_LIMIT=3', ['PROD_RETRY_LIMIT=7']],
  ['sections for two environments', '## Staging\nThe retry limit is 3.\n\n## Production\nThe retry limit is 7.',
    ['The retry limit is 7.']],
];

for (const [name, text, expected] of reproduced) {
  test(`evidence keeps ${name}`, () => {
    const state = record(text);
    const evidence = findEvidence(state, query);
    assert.deepEqual(evidence.map(({ quote }) => quote), expected);
    const [version] = state.sources[0].versions;
    for (const entry of [...evidence, ...passages(version)]) assert.equal(version.text.slice(entry.start, entry.end), entry.quote);
  });
}

test('another environment is not evidence for a production question', () => {
  for (const [text, title] of [
    ['The staging retry limit is 3.'],
    ['The non-production retry limit is 3.'],
    ['The retry limit is 3.', '[Synthetic] Staging retry settings'],
    ['In staging, requests are retried. The retry limit is 3.'],
    ['staging:\n  retryLimit: 3'],
  ]) assert.deepEqual(quotes(record(text, title)), [], text);

  const staging = record('The staging retry limit is 3.');
  assert.deepEqual(quotes(staging, 'What is the staging retry limit?'), ['The staging retry limit is 3.']);
  assert.deepEqual(quotes(staging, 'What is the retry limit?'), ['The staging retry limit is 3.']);
  assert.deepEqual(quotes(staging, 'And the limit?', { followup: query }), []);
  assert.deepEqual(quotes(staging, query, { matchEnvironment: false }), ['The staging retry limit is 3.']);
  // A passage comparing both environments keeps its full context.
  const both = 'The production retry limit is 7, while staging allows 3.';
  assert.deepEqual(quotes(record(both)), [both]);
  // Production requests followed by a staging figure must not borrow it.
  assert.deepEqual(quotes(record('Production requests are retried. The staging limit is 3.')), ['Production requests are retried.']);
});

test('a sentence matched only through its title does not absorb the next one', () => {
  const state = record('Fabricated demonstration record. The delivery lead time is 6 weeks.', '[Synthetic] BRACKET-12 delivery delay');
  assert.ok(quotes(state, 'What is the BRACKET-12 delivery delay?').every((quote) => !quote.startsWith('Fabricated demonstration record. The')));
});

test('the reproduced defects are fixed for uploaded documents through the API', { skip: !database }, async (t) => {
  const { login, ok, ask } = await serve(t);
  const buyer = await login('buyer');
  const documents = [
    ['wrapped.md', 'The production retry limit for failed\ndeployment requests is 7.\n'],
    ['decimal.txt', 'The production retry limit window is 2.5 minutes.\n'],
    ['following.md', 'Production requests are retried. The limit is 9.\n'],
    ['config.txt', 'staging.retryLimit = 3\nprod.retryLimit = 6\n'],
    ['staging.md', 'The staging retry limit is 4.\n'],
  ];
  for (const [name, text] of documents) {
    const upload = new FormData();
    upload.set('file', new Blob([text]), name);
    upload.set('metadata', JSON.stringify({ title: `[Synthetic] ${name}`, kind: 'report' }));
    await ok(buyer, 'ingest', upload);
  }
  // Adaption returns every retrieved passage, so nothing is hidden by the top three.
  const { citations } = await ask(buyer, { useModel: true });
  assert.deepEqual(citations.map(({ quote }) => quote).sort(), [
    'Production requests are retried. The limit is 9.',
    'The production retry limit for failed\ndeployment requests is 7.',
    'The production retry limit window is 2.5 minutes.',
    'prod.retryLimit = 6',
  ]);
  for (const entry of citations) {
    const { version } = await ok(buyer, `sources/${entry.sourceId}/versions/${entry.versionId}`);
    assert.equal(version.text.slice(entry.start, entry.end), entry.quote);
  }
});

test('an abbreviation does not end a passage before its value', () => {
  for (const text of ['The limit is low, e.g. 2 attempts.', 'The limit is low, e.g.  2 attempts.', 'The wait is approx. 5 minutes.',
    'The limit is low, i.e.\r\n two attempts.']) assert.deepEqual(passages({ text }).map(({ quote }) => quote), [text]);
});

// Source text is untrusted: splitting and ranking must stay fast on the worst
// shapes a workspace can store. The bounds are far above the expected times.
test('extraction and matching stay fast on hostile and very large text', { timeout: 20_000 }, () => {
  const size = 48_000;
  const started = performance.now();
  for (const text of ['.'.repeat(size) + 'a', `key:${' '.repeat(size)}x y`, `a${'A'.repeat(size)}_`, 'word '.repeat(size / 5)]) {
    passages({ text });
  }
  const state = empty();
  for (let index = 0; index < 40; index += 1) {
    ingest(state, { id: 'author', role: 'contributor' },
      { title: `Record ${index}`, kind: 'report', text: `${index} ${'Production retry limit is set. '.repeat(1500)}` });
  }
  assert.equal(findEvidence(state, query).length, 6);
  assert.ok(performance.now() - started < 5000, `took ${Math.round(performance.now() - started)}ms`);
});

test('Decision Preflight spans environments but never departments', { skip: !database }, async (t) => {
  const { login, ok, add, ask } = await serve(t);
  const buyer = await login('buyer');
  const planner = await login('planner');
  const source = await add(buyer, { title: '[Synthetic] Staging retry settings', kind: 'runbook', text: 'The staging retry limit is 3.' });
  const proposed = { proposed: 'Change the production retry limit' };
  assert.deepEqual((await ok(buyer, 'preflight', proposed)).evidence.map(({ sourceId }) => sourceId), [source.id]);
  assert.deepEqual(await ok(planner, 'preflight', proposed), { evidence: [], open: [] });
  assert.deepEqual(await ask(buyer), noEvidence);
});

test('random text after a question finds nothing instead of reusing the previous evidence', async () => {
  const { demo, findEvidence } = await import('../src/domain.js');
  const followup = 'What is the production retry limit?';
  for (const query of ['qzxvbn', 'asdf qwer', 'zzzz it']) assert.deepEqual(findEvidence(demo(), query, { followup }), [], query);
  assert.ok(findEvidence(demo(), 'And in staging?', { followup }).length > 0);
  assert.ok(findEvidence(demo(), 'What about it?', { followup }).length > 0);
});
