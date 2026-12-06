import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { empty, ingest } from '../src/domain.js';
import { createApp } from '../src/server.js';

const purpose = 'delivery-planning';
const modelId = 'adaption-test-model';
const apiKey = 'test-adaption-key';
const endpoint = 'https://api.prod.adaptionlabs.ai/api/v1/responses';

function seed() {
  const state = empty();
  const author = { id: 'seed', role: 'contributor' };
  const policy = ingest(state, author, {
    title: 'Production retry policy', kind: 'policy', project: 'Platform',
    text: 'Production retry limit is 5. This limit applies to failed deployment requests.',
  }).source;
  ingest(state, author, {
    title: 'Runbook B · Deployment recovery', kind: 'runbook', project: 'Operations',
    text: 'Use 5 retries. Escalate a persistent failure to Platform Engineering.', dependencies: [policy.id],
  });
  ingest(state, author, { title: 'Silverfern memo', kind: 'report', project: 'Finance',
    text: 'Silverfern supplier negotiation price is 987654.' });
  return state;
}

function memoryStore(packages = []) {
  const sessions = new Map();
  const vaults = new Map();
  return {
    kind: 'memory-prism',
    async check() {},
    async close() {},
    async openSession(workspace, id, identity) { sessions.set(`${workspace}/${id}`, identity); },
    async session(workspace, id) { return sessions.get(`${workspace}/${id}`); },
    async closeSession(workspace, id) { sessions.delete(`${workspace}/${id}`); },
    async run(actor, work, { write = false } = {}) {
      const key = `${actor.workspace}/${actor.department}`;
      if (!vaults.has(key)) vaults.set(key, seed());
      const state = vaults.get(key);
      const value = work(state, []);
      if (write) vaults.set(key, state);
      return value;
    },
    async released() { return [...packages]; },
  };
}

const demoEnv = (extra = {}) => ({
  DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true',
  PRISM_DEMO_SESSION_SECRET: randomBytes(32).toString('hex'),
  PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`, PRISM_DATABASE_URL: 'postgres://unused',
  ADAPTION_ENABLED: 'true', ADAPTION_SYNTHETIC_ONLY: 'true',
  ADAPTION_API_KEY: apiKey, ADAPTION_MODEL_ID: modelId, ...extra,
});

const shown = (text, { status = 200, usage } = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  async json() {
    return {
      output: [
        { type: 'reasoning', summary: [] },
        { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] },
      ],
      ...(usage && { usage }),
    };
  },
});

const payload = (value, options) => shown(typeof value === 'string' ? value : JSON.stringify(value), options);

function fakeFetch(handler) {
  const calls = [];
  const request = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, options, body });
    return handler({ url, options, body, calls });
  };
  request.calls = calls;
  return request;
}

async function serve(t, { request = fakeFetch(() => payload({ sufficient: false, statements: [], uncertainty: 'No answer.' })), packages = [], env = {} } = {}) {
  const store = memoryStore(packages);
  const server = createApp(demoEnv(env), store, { fetch: request }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await store.close(); });
  const call = async (client, path, body, method = body ? 'POST' : 'GET', headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method,
      headers: {
        'X-Nexus-Request': '1', 'Content-Type': 'application/json',
        ...(client?.cookie && { Cookie: client.cookie }),
        ...(client?.session && { 'X-Nexus-Session': client.session }), ...headers,
      },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
  };
  const login = async (identity) => {
    const response = await call(undefined, 'session', { identity });
    assert.equal(response.status, 201, response.body.error);
    const client = { cookie: response.cookie.split(';')[0] };
    const state = await call(client, 'state');
    assert.equal(state.status, 200, state.body.error);
    return { ...client, session: state.body.session, state: state.body };
  };
  return { call, login };
}

const generated = (statements, uncertainty = 'Only the cited policy was checked.') =>
  ({ sufficient: true, statements, uncertainty });

test('Adaption answers Ask with validated statements, citation markers and a measured provider record', async (t) => {
  const request = fakeFetch(() => payload(`\`\`\`json\n${JSON.stringify(generated([
    { text: 'The production retry limit is 5.', citations: [1] },
  ]))}\n\`\`\``, { usage: { input_tokens: 12, output_tokens: 20, total_tokens: 32 } }));
  const { call, login } = await serve(t, { request });
  const buyer = await login('buyer');
  const answer = await call(buyer, 'ask', { query: 'What is the production retry limit?', useModel: true });
  assert.equal(answer.status, 200, answer.body.error);
  assert.equal(answer.body.adaption.status, 'generated');
  assert.equal(answer.body.adaption.provider, 'Adaption');
  assert.equal(answer.body.adaption.model, modelId);
  assert.equal(typeof answer.body.adaption.latencyMs, 'number');
  assert.deepEqual(answer.body.adaption.statements, [{ text: 'The production retry limit is 5.', citations: [1] }]);
  assert.equal(answer.body.adaption.uncertainty, 'Only the cited policy was checked.');
  assert.deepEqual(answer.body.adaption.usage, { inputTokens: 12, outputTokens: 20, totalTokens: 32 });
  assert.equal(answer.body.citations[0].id, 1);
  assert.match(answer.body.citations[0].quote, /5/);
  assert.doesNotMatch(JSON.stringify(answer.body), new RegExp(apiKey));

  assert.equal(request.calls.length, 1);
  const { url, options, body } = request.calls[0];
  assert.equal(url, endpoint);
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.Authorization, `Bearer ${apiKey}`);
  assert.equal(body.model, modelId);
  assert.equal(body.store, false);
  assert.equal(body.temperature, 0);
  assert.equal(typeof body.max_output_tokens, 'number');
  assert.equal(typeof body.instructions, 'string');
  assert.equal(body.tools, undefined);
  assert.equal(body.previous_response_id, undefined);
  assert.equal(body.conversation, undefined);
  const input = JSON.parse(body.input);
  assert.equal(input.question, 'What is the production retry limit?');
  assert.deepEqual(Object.keys(input.evidence[0]).sort(), ['id', 'quote', 'title']);
  assert.ok(input.evidence.every((entry) => !('text' in entry) && entry.quote.length <= 600));
});

for (const [name, handler, reason] of [
  ['times out', () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); }, 'timeout'],
  ['rejects the credential', () => shown('', { status: 401 }), 'auth'],
  ['is rate limited', () => shown('', { status: 429 }), 'rate_limit'],
  ['returns a provider error', () => shown('', { status: 500 }), 'provider_error'],
]) {
  test(`Adaption ${name} as an honest unavailable outcome, not an answer`, async (t) => {
    const request = fakeFetch(handler);
    const { call, login } = await serve(t, { request });
    const buyer = await login('buyer');
    const answer = await call(buyer, 'ask', { query: 'What is the production retry limit?', useModel: true });
    assert.equal(answer.status, 200, answer.body.error);
    assert.equal(answer.body.adaption.status, 'unavailable');
    assert.equal(answer.body.adaption.reason, reason);
    assert.equal(answer.body.adaption.provider, 'Adaption');
    assert.equal(answer.body.adaption.model, modelId);
    assert.equal(typeof answer.body.adaption.latencyMs, 'number');
    assert.equal(answer.body.adaption.statements, undefined);
    assert.ok(answer.body.citations.length >= 1);
    assert.equal(answer.body.mode, 'extractive');
    assert.doesNotMatch(JSON.stringify(answer.body), new RegExp(apiKey));
  });
}

test('Adaption rejects malformed output, invented citations and unsupported numbers', async (t) => {
  for (const [label, output] of [
    ['malformed output', 'Not a JSON object.'],
    ['invented citation', generated([{ text: 'The production retry limit is 5.', citations: [99] }])],
    ['unsupported number', generated([{ text: 'The production retry limit is 9.', citations: [1] }])],
    ['unsupported spelled number', generated([{ text: 'The production retry limit is nine.', citations: [1] }])],
    ['unsupported number in uncertainty', generated([{ text: 'The production retry limit is 5.', citations: [1] }], 'It may really be 99.')],
    ['address in uncertainty', generated([{ text: 'The production retry limit is 5.', citations: [1] }], 'Confirm at https://example.test/login')],
  ]) {
    const request = fakeFetch(() => payload(output));
    const { call, login } = await serve(t, { request });
    const buyer = await login('buyer');
    const answer = await call(buyer, 'ask', { query: 'What is the production retry limit?', useModel: true });
    assert.equal(answer.body.adaption.status, 'unavailable', label);
    assert.equal(answer.body.adaption.reason, 'invalid_output', label);
    assert.equal(answer.body.adaption.statements, undefined, label);
  }
});

test('Adaption abstains without presenting an answer', async (t) => {
  const request = fakeFetch(() => payload({ sufficient: false, statements: [], uncertainty: 'The evidence does not state a retry limit.' }));
  const { call, login } = await serve(t, { request });
  const buyer = await login('buyer');
  const answer = await call(buyer, 'ask', { query: 'What is the production retry limit?', useModel: true });
  assert.equal(answer.body.adaption.status, 'abstained');
  assert.equal(answer.body.adaption.uncertainty, 'The evidence does not state a retry limit.');
  assert.equal(answer.body.adaption.statements, undefined);
  assert.ok(answer.body.citations.length >= 1);
});

test('Adaption makes no provider call when retrieval returns no evidence or a released price question', async (t) => {
  const request = fakeFetch(() => payload(generated([{ text: 'BRACKET-12 delivery is delayed 6 days.', citations: [1] }])));
  const packages = [{
    id: randomUUID(), originDepartment: 'procurement', recipientDepartment: 'production', purpose,
    fields: { component: 'BRACKET-12', delayDays: 6, scheduleImpact: 'confirmed', mitigation: 'planned' },
    privateText: 'Silverfern supplier price 987654',
  }];
  const { call, login } = await serve(t, { request, packages });
  const buyer = await login('buyer');
  const none = await call(buyer, 'ask', { query: 'unrelated nonexistent topic', useModel: true });
  assert.equal(none.body.mode, 'abstained');
  assert.equal(none.body.adaption, undefined);
  assert.equal(request.calls.length, 0);

  const planner = await login('planner');
  const released = await call(planner, 'ask', { query: 'What is the BRACKET-12 delivery delay?', purpose, useModel: true });
  assert.equal(released.status, 200, released.body.error);
  assert.equal(released.body.adaption.status, 'generated');
  assert.equal(request.calls.length, 1);
  const sent = JSON.stringify(request.calls[0].body);
  assert.match(sent, /BRACKET-12/);
  assert.doesNotMatch(sent, /Silverfern|987654/);
  assert.equal(JSON.parse(request.calls[0].body.input).evidence.length, 1);

  const price = await call(planner, 'ask', { query: 'What is the supplier price for BRACKET-12?', purpose, useModel: true });
  assert.equal(price.body.mode, 'abstained');
  assert.equal(price.body.adaption, undefined);
  assert.equal(request.calls.length, 1);
});

test('Adaption is disabled for PRISM token accounts', async (t) => {
  const token = randomBytes(32).toString('hex');
  const request = fakeFetch(() => payload(generated([{ text: 'The production retry limit is 5.', citations: [1] }])));
  const store = memoryStore();
  const env = {
    DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DATABASE_URL: 'postgres://unused',
    ADAPTION_ENABLED: 'true', ADAPTION_SYNTHETIC_ONLY: 'true',
    ADAPTION_API_KEY: apiKey, ADAPTION_MODEL_ID: modelId,
    NEXUS_ACCOUNTS: JSON.stringify([{ id: 'person', workspace: 'real-org', department: 'procurement', role: 'reviewer',
      tokenHash: createHash('sha256').update(token).digest('hex') }]),
  };
  const server = createApp(env, store, { fetch: request }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await store.close(); });
  const call = async (path, body) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'X-Nexus-Request': '1', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const state = await call('state');
  assert.equal(state.status, 200, state.body.error);
  assert.equal(state.body.adaption, undefined);
  assert.equal(state.body.model, null);
  const answer = await call('ask', { query: 'What is the production retry limit?', useModel: true });
  assert.equal(answer.body.mode, 'extractive');
  assert.equal(answer.body.adaption, undefined);
  assert.equal(request.calls.length, 0);
  const explain = await call(`changes/${randomUUID()}/explain`, {});
  assert.equal(explain.status, 404);
  assert.equal(request.calls.length, 0);
});

test('Knowledge CI explains only the caller vault and returns 404 across departments', async (t) => {
  const request = fakeFetch(() => payload(generated([
    { text: 'The production retry limit changes from 5 to 2.', citations: [1, 2] },
  ])));
  const { call, login } = await serve(t, { request });
  const buyer = await login('buyer');
  const proposed = await call(buyer, 'ingest', { sourceId: buyer.state.sources.find((source) => source.title === 'Production retry policy').id,
    text: 'Production retry limit is 2. This limit applies to failed deployment requests.' });
  assert.equal(proposed.status, 200, proposed.body.error);
  const changeId = proposed.body.change.id;
  const explained = await call(buyer, `changes/${changeId}/explain`, {});
  assert.equal(explained.status, 200, explained.body.error);
  assert.equal(explained.body.adaption.status, 'generated');
  assert.deepEqual(explained.body.adaption.statements[0].citations, [1, 2]);
  assert.equal(request.calls.length, 1);
  const input = JSON.parse(request.calls[0].body.input);
  assert.match(input.question, /Production retry policy/);
  assert.ok(input.evidence.some((entry) => entry.quote.includes('5')));
  assert.ok(input.evidence.some((entry) => entry.quote.includes('2')));
  assert.ok(input.evidence.some((entry) => entry.title.includes('Runbook B')));
  assert.ok(input.evidence.length <= 6);

  const planner = await login('planner');
  const forbidden = await call(planner, `changes/${changeId}/explain`, {});
  assert.equal(forbidden.status, 404);
  assert.equal(request.calls.length, 1);
});

const delivery = () => ({
  id: randomUUID(), originDepartment: 'procurement', recipientDepartment: 'production', purpose,
  fields: { component: 'BRACKET-12', delayDays: 6, scheduleImpact: 'confirmed', mitigation: 'planned' },
});
const deliveryAnswer = () => payload(generated([{ text: 'BRACKET-12 delivery is delayed 6 days.', citations: [1] }]));

test('a package revoked during the model call is not returned', async (t) => {
  const packages = [delivery()];
  const request = fakeFetch(() => { packages.length = 0; return deliveryAnswer(); });
  const { call, login } = await serve(t, { request, packages });
  const planner = await login('planner');
  const answer = await call(planner, 'ask', { query: 'What is the BRACKET-12 delivery delay?', purpose, useModel: true });
  assert.equal(request.calls.length, 1);
  assert.equal(answer.body.mode, 'abstained');
  assert.deepEqual(answer.body.citations, []);
  assert.equal(answer.body.adaption, undefined);
  assert.doesNotMatch(JSON.stringify(answer.body), /delayed|confirmed/);
});

test('a session that ends during the model call receives no answer', async (t) => {
  let end;
  const request = fakeFetch(async () => { await end(); return deliveryAnswer(); });
  const { call, login } = await serve(t, { request, packages: [delivery()] });
  const planner = await login('planner');
  end = () => call(planner, 'session', undefined, 'DELETE');
  const answer = await call(planner, 'ask', { query: 'What is the BRACKET-12 delivery delay?', purpose, useModel: true });
  assert.equal(answer.status, 401);
  assert.equal(answer.body.citations, undefined);
});

test('model calls stop at the hourly cap', async (t) => {
  const request = fakeFetch(deliveryAnswer);
  const { call, login } = await serve(t, { request, packages: [delivery()], env: { ADAPTION_HOURLY_LIMIT: '1' } });
  const planner = await login('planner');
  const ask = () => call(planner, 'ask', { query: 'What is the BRACKET-12 delivery delay?', purpose, useModel: true });
  assert.equal((await ask()).body.adaption.status, 'generated');
  assert.equal((await ask()).body.adaption.reason, 'rate_limit');
  assert.equal(request.calls.length, 1);
});

test('Adaption is disabled by default and makes zero provider calls when any gate condition is missing', async (t) => {
  const cases = [
    ['ADAPTION_ENABLED omitted', { ADAPTION_ENABLED: undefined }],
    ['ADAPTION_ENABLED false', { ADAPTION_ENABLED: 'false' }],
    ['ADAPTION_SYNTHETIC_ONLY omitted', { ADAPTION_SYNTHETIC_ONLY: undefined }],
    ['ADAPTION_SYNTHETIC_ONLY false', { ADAPTION_SYNTHETIC_ONLY: 'false' }],
    ['ADAPTION_API_KEY omitted', { ADAPTION_API_KEY: undefined }],
    ['ADAPTION_MODEL_ID omitted', { ADAPTION_MODEL_ID: undefined }],
  ];
  for (const [label, extra] of cases) {
    const request = fakeFetch(() => payload(generated([{ text: 'The production retry limit is 5.', citations: [1] }])));
    const { call, login } = await serve(t, { request, env: extra });
    const buyer = await login('buyer');
    assert.equal(buyer.state.adaption, undefined, label);
    const answer = await call(buyer, 'ask', { query: 'What is the production retry limit?', useModel: true });
    assert.equal(answer.status, 200, label);
    assert.equal(answer.body.mode, 'extractive', label);
    assert.equal(answer.body.adaption, undefined, label);
    assert.ok(answer.body.citations.length >= 1, label);
    const explain = await call(buyer, `changes/${randomUUID()}/explain`, {});
    assert.equal(explain.status, 404, label);
    assert.equal(request.calls.length, 0, label);
  }
});

test('Adaption is disabled in standard DEMO_MODE without PRISM_DEMO_LOGIN', async (t) => {
  const request = fakeFetch(() => payload(generated([{ text: 'Production retry limit is five.', citations: [1] }])));
  const server = createApp({
    DEMO_MODE: 'true',
    ADAPTION_ENABLED: 'true', ADAPTION_SYNTHETIC_ONLY: 'true',
    ADAPTION_API_KEY: apiKey, ADAPTION_MODEL_ID: modelId,
  }, undefined, { fetch: request }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const call = async (path, body) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Nexus-Request': '1', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const state = await call('state');
  assert.equal(state.status, 200);
  assert.equal(state.body.adaption, undefined);
  const answer = await call('ask', { query: 'What is the production retry limit?', useModel: true });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.mode, 'extractive');
  assert.equal(answer.body.adaption, undefined);
  assert.equal(request.calls.length, 0);
});

test('disclosure proposal reason never reaches Adaption', async (t) => {
  const secretReason = 'PRIVATE-REASON-99182-INTERNAL-ONLY';
  const request = fakeFetch(() => payload(generated([{ text: 'BRACKET-12 delivery is delayed 6 days.', citations: [1] }])));
  const { call, login } = await serve(t, { request });
  const buyer = await login('buyer');
  const source = buyer.state.sources.find((entry) => entry.title === 'Production retry policy');
  const proposed = await call(buyer, 'prism/disclosures', {
    sourceId: source.id, recipientDepartment: 'production', purpose,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    fields: { component: 'BRACKET-12', delayDays: 6, scheduleImpact: 'confirmed', mitigation: 'planned' },
    reason: secretReason,
  });
  assert.equal(proposed.status, 201, proposed.body.error);
  await call(buyer, 'ask', { query: 'What is the production retry limit?', useModel: true });
  await call(buyer, 'ask', { query: secretReason, useModel: true });
  const change = await call(buyer, 'ingest', { sourceId: source.id, text: 'Production retry limit is 2.' });
  await call(buyer, `changes/${change.body.change.id}/explain`, {});
  assert.ok(request.calls.length >= 1);
  for (const sent of request.calls) {
    assert.doesNotMatch(JSON.stringify(sent.body), new RegExp(secretReason));
  }
});

test('the built bundle carries neither the Adaption key name nor the endpoint', async (t) => {
  const assets = new URL('../dist/assets/', import.meta.url);
  const names = await readdir(assets).catch(() => []);
  if (!names.length) return t.skip('Run npm run build first.');
  const bundle = (await Promise.all(names.map((name) => readFile(new URL(name, assets), 'utf8')))).join('\n');
  assert.doesNotMatch(bundle, /ADAPTION_ENABLED|ADAPTION_SYNTHETIC_ONLY|ADAPTION_API_KEY|ADAPTION_MODEL_ID|api\.prod\.adaptionlabs\.ai/);
});

test('ADAPTION_HOURLY_LIMIT is passed as optional in preview configs and blank falls back to 60', async (t) => {
  const [cloudPreview, neonPreview] = await Promise.all([
    readFile(new URL('../cloud/prism-preview.ts', import.meta.url), 'utf8'),
    readFile(new URL('../neon.prism-preview.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(cloudPreview, /ADAPTION_HOURLY_LIMIT:\s*process\.env\.ADAPTION_HOURLY_LIMIT/);
  assert.match(neonPreview, /ADAPTION_HOURLY_LIMIT:\s*\{\s*value:\s*process\.env\.ADAPTION_HOURLY_LIMIT,\s*required:\s*false\s*\}/);

  const request = fakeFetch(deliveryAnswer);
  const { call, login } = await serve(t, { request, packages: [delivery()], env: { ADAPTION_HOURLY_LIMIT: '' } });
  const planner = await login('planner');
  const first = await call(planner, 'ask', { query: 'What is the BRACKET-12 delivery delay?', purpose, useModel: true });
  assert.equal(first.body.adaption.status, 'generated');
  assert.equal(request.calls.length, 1);
});

test('a Court ruling is labelled as a model opinion when it is sent for explanation', async () => {
  const { explainWithAdaption } = await import('../src/adaption.js');
  let sent = '';
  await explainWithAdaption({ question: 'What was decided?', config: { key: apiKey, endpoint, model: modelId },
    evidence: [{ id: 'e1', title: 'Court record for "X"', quote: 'Outcome: approved.', generated: 'court' }, { id: 'e2', title: 'Runbook', quote: 'Retry five times.' }],
    request: async (_url, options) => { sent = options.body; return new Response(JSON.stringify({ output_text: '{}' })); } });
  assert.match(sent, /COURT RULING, model-generated opinion, not a recorded source: Court record/);
  assert.doesNotMatch(sent, /COURT RULING[^"]*Runbook/);
});
