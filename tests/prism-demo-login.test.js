import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';
import { createApp } from '../src/server.js';
import { createPrismStore } from '../src/prism-store.js';

const database = process.env.TEST_PRISM_DATABASE_URL;
const purpose = 'delivery-planning';
const secret = () => randomBytes(32).toString('hex');
const demoEnv = (extra) => ({
  DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DEMO_LOGIN: 'true', PRISM_DEMO_SESSION_SECRET: secret(),
  PRISM_DEMO_WORKSPACE: `prism-demo-${randomUUID()}`, PRISM_DATABASE_URL: database ?? 'postgres://neural_nexus_prism_app@127.0.0.1:1/none', ...extra,
});

async function serve(t, env, store = createPrismStore(env.PRISM_DATABASE_URL)) {
  const server = createApp(env, store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await store.close?.(); });
  const url = (path) => `http://127.0.0.1:${server.address().port}/api/${path}`;
  const seen = [];
  const call = async (client, path, body, method = body ? 'POST' : 'GET', headers = {}) => {
    const response = await fetch(url(path), {
      method,
      headers: { 'X-Nexus-Request': '1', 'Content-Type': 'application/json', ...(client?.cookie && { Cookie: client.cookie }),
        ...(client?.session && { 'X-Nexus-Session': client.session }), ...headers },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    let parsed = text;
    try { parsed = JSON.parse(text); } catch {}
    const result = { status: response.status, body: parsed, cookie: response.headers.get('set-cookie') };
    seen.push(JSON.stringify(result.body));
    return result;
  };
  const login = async (identity) => {
    const response = await call(undefined, 'session', { identity });
    assert.equal(response.status, 201, response.body.error);
    const client = { cookie: response.cookie.split(';')[0], setCookie: response.cookie, login: response.body };
    const state = await call(client, 'state');
    assert.equal(state.status, 200, state.body.error);
    return { ...client, session: state.body.session, state: state.body };
  };
  return { call, login, seen };
}

test('demo login refuses every configuration that could expose real data', () => {
  const store = { kind: 'unused' };
  const account = { id: 'person', workspace: 'real-org', department: 'procurement', role: 'reviewer', tokenHash: 'a'.repeat(64) };
  assert.doesNotThrow(() => createApp(demoEnv(), store));
  for (const [extra, expected] of [
    [{ NEXUS_ACCOUNTS: JSON.stringify([account]) }, /beside configured accounts/],
    [{ PRISM_DEMO_WORKSPACE: 'real-org' }, /synthetic PRISM_DEMO_WORKSPACE/],
    [{ PRISM_DEMO_WORKSPACE: undefined }, /synthetic PRISM_DEMO_WORKSPACE/],
    [{ PRISM_DEMO_SESSION_SECRET: 'short' }, /at least 32/],
    [{ PRISM_DEMO_SESSION_TTL_SECONDS: '999999' }, /between 1 and 28800/],
    [{ PRISM_MODE: 'false' }, /private PRISM runtime/],
    [{ DEMO_MODE: 'true' }, /PRISM requires a private runtime|private PRISM runtime/],
  ]) assert.throws(() => createApp(demoEnv(extra), store), expected);
});

test('real organizational mode has no role sign-in', async (t) => {
  const token = secret();
  const { call } = await serve(t, {
    DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DATABASE_URL: 'unused',
    NEXUS_ACCOUNTS: JSON.stringify([{ id: 'person', workspace: 'real-org', department: 'procurement', role: 'reviewer',
      tokenHash: createHash('sha256').update(token).digest('hex') }]),
  }, { kind: 'unused' });
  const anonymous = await call(undefined, 'session', { identity: 'reviewer' });
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.cookie, null);
  assert.equal(anonymous.body.login, undefined);
  const signedIn = await call(undefined, 'session', { identity: 'reviewer' }, 'POST', { Authorization: `Bearer ${token}` });
  assert.equal(signedIn.status, 404);
  assert.equal(signedIn.cookie, null);
});

test('demo identities are server-defined, isolated and revocable across instances', { skip: !database }, async (t) => {
  const env = demoEnv();
  const a = await serve(t, env);
  const b = await serve(t, env);

  const unauthenticated = await a.call(undefined, 'state');
  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthenticated.body.login, 'roles');

  for (const body of [{ identity: 'admin' }, { identity: '__proto__' }, { identity: ['buyer'] }, { identity: 'planner', department: 'procurement' },
    { identity: 'buyer', role: 'reviewer' }, {}]) {
    const response = await a.call(undefined, 'session', body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(response.cookie, null);
  }
  assert.equal((await a.call(undefined, 'session', { identity: 'buyer' }, 'POST', { 'X-Nexus-Request': '' })).status, 403);

  const expected = {
    buyer: ['Synthetic Procurement Buyer', 'procurement', 'contributor'],
    reviewer: ['Synthetic Procurement Reviewer', 'procurement', 'reviewer'],
    planner: ['Synthetic Production Planner', 'production', 'reader'],
  };
  const people = {};
  for (const [identity, [title, department, role]] of Object.entries(expected)) {
    const client = await a.login(identity);
    assert.deepEqual(client.login, { identity, id: identity, title, department, role, session: client.session });
    assert.deepEqual([client.state.actor, client.state.identityTitle, client.state.department, client.state.role], [identity, title, department, role]);
    for (const flag of [/HttpOnly/i, /SameSite=Strict/i, /Max-Age=3600/i]) assert.match(client.setCookie, flag);
    people[identity] = client;
  }
  const { buyer, reviewer, planner } = people;

  // Browser-supplied claims and bearer tokens change nothing.
  const spoofed = await a.call(planner, 'state?department=procurement&role=reviewer', undefined, 'GET', { 'X-Department': 'procurement', 'X-Role': 'reviewer' });
  assert.deepEqual([spoofed.body.department, spoofed.body.role], ['production', 'reader']);
  assert.equal((await a.call(undefined, 'state', undefined, 'GET', { Authorization: `Bearer ${secret()}` })).status, 401);
  const forged = { cookie: buyer.cookie.replace(/.$/, (last) => last === 'A' ? 'B' : 'A'), session: buyer.session };
  assert.equal((await a.call(forged, 'state')).status, 401);
  // A page holding one identity cannot act through another identity's cookie.
  assert.equal((await a.call({ cookie: reviewer.cookie, session: buyer.session }, 'state')).status, 401);
  assert.equal((await a.call({ cookie: reviewer.cookie }, `prism?purpose=${purpose}`)).status, 401);

  const text = 'Silverfern supplier negotiation price 987654. BRACKET-12 delivery schedule will move six days.';
  const added = await a.call(buyer, 'ingest', { title: 'Silverfern confidential contract', kind: 'report', text });
  assert.equal(added.status, 200, added.body.error);
  const source = added.body.source;
  const proposal = { sourceId: source.id, recipientDepartment: 'production', purpose, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    fields: { component: 'BRACKET-12', delayDays: 6, scheduleImpact: 'confirmed', mitigation: 'planned' } };
  const draft = await a.call(buyer, 'prism/disclosures', proposal);
  assert.equal(draft.status, 201, draft.body.error);
  const review = `prism/disclosures/${draft.body.id}/review`;
  assert.equal((await a.call(buyer, review, { outcome: 'approved' })).status, 403);
  assert.equal((await a.call(planner, review, { outcome: 'approved' })).status, 403);
  assert.equal((await a.call(planner, 'ingest', { title: 'Denied', kind: 'report', text: 'Denied' })).status, 403);
  // The reviewer cannot approve a release they proposed.
  const own = await a.call(reviewer, 'prism/disclosures', { ...proposal, fields: { ...proposal.fields, delayDays: 2 } });
  assert.equal((await a.call(reviewer, `prism/disclosures/${own.body.id}/review`, { outcome: 'approved' })).status, 403);

  const approved = await b.call(reviewer, review, { outcome: 'approved' });
  assert.equal(approved.status, 200, approved.body.error);
  const path = `prism/packages/${approved.body.packageId}?purpose=${purpose}`;
  const received = await b.call(planner, path);
  assert.equal(received.status, 200);
  assert.deepEqual(received.body.fields, proposal.fields);
  assert.equal((await b.call(planner, `sources/${source.id}/versions/${source.current}`)).status, 404);
  for (const response of [await a.call(planner, 'state'), await a.call(planner, `prism?purpose=${purpose}`),
    await a.call(planner, 'ask', { query: 'Silverfern supplier negotiation price' }),
    await a.call(planner, 'ask', { query: 'BRACKET-12 delivery delay', purpose })]) {
    assert.equal(response.status, 200);
    assert.doesNotMatch(JSON.stringify(response.body), /Silverfern|987654/);
  }
  assert.equal((await a.call(planner, `prism/disclosures/${draft.body.id}/revoke`, {})).status, 403);

  assert.equal((await a.call(reviewer, `prism/disclosures/${draft.body.id}/revoke`, {})).status, 200);
  assert.equal((await b.call(planner, path)).status, 404);
  assert.equal((await b.call(planner, `prism?purpose=${purpose}`)).body.incoming.length, 0);
  assert.doesNotMatch(JSON.stringify((await b.call(planner, 'ask', { query: 'BRACKET-12 delivery delay', purpose })).body), /6 days/);

  // Sign-out on one instance ends the session everywhere, even for a saved cookie.
  assert.deepEqual((await a.call(buyer, 'session', undefined, 'DELETE')).body, { signedOut: true });
  assert.equal((await a.call(buyer, 'state')).status, 401);
  assert.equal((await b.call(buyer, 'state')).status, 401);
  // Switching identity revokes the one it replaces.
  const switched = await a.call(reviewer, 'session', { identity: 'planner' });
  assert.equal(switched.status, 201);
  assert.equal((await b.call(reviewer, 'state')).status, 401);
  // A stale page signing out does not end the session that replaced it.
  const current = { cookie: switched.cookie.split(';')[0] };
  const stale = await a.call({ cookie: current.cookie, session: reviewer.session }, 'session', undefined, 'DELETE');
  assert.equal(stale.cookie, null);
  assert.equal((await a.call(current, 'state')).status, 200);

  const exposed = [...a.seen, ...b.seen].join('\n');
  for (const value of [env.PRISM_DEMO_SESSION_SECRET, env.PRISM_DATABASE_URL, 'tokenHash', buyer.cookie.split('.').at(-1)]) {
    assert.ok(!exposed.includes(value));
  }
});

test('expired demo sessions are rejected', { skip: !database }, async (t) => {
  const { call, login } = await serve(t, demoEnv({ PRISM_DEMO_SESSION_TTL_SECONDS: '2' }));
  const client = await login('reviewer');
  await wait(2500);
  const response = await call(client, 'state');
  assert.equal(response.status, 401);
  assert.equal(response.body.login, 'roles');
});

test('a session cannot be replayed against another synthetic organization', { skip: !database }, async (t) => {
  const shared = secret();
  const first = await serve(t, demoEnv({ PRISM_DEMO_SESSION_SECRET: shared }));
  const second = await serve(t, demoEnv({ PRISM_DEMO_SESSION_SECRET: shared }));
  const client = await first.login('buyer');
  assert.equal((await second.call(client, 'state')).status, 401);
});

test('the built interface carries no credential or session secret references', async (t) => {
  const assets = new URL('../dist/assets/', import.meta.url);
  const names = await readdir(assets).catch(() => []);
  if (!names.length) return t.skip('Run npm run build first.');
  const bundle = (await Promise.all(names.map((name) => readFile(new URL(name, assets), 'utf8')))).join('\n');
  assert.doesNotMatch(bundle, /PRISM_[A-Z]|NEXUS_ACCOUNTS|tokenHash|\.env\.|DEMO_SESSION_SECRET|prism-preview-/);
  // The one 64-character hex string expected is the public benchmark corpus hash.
  const { corpusSha256 } = JSON.parse(await readFile(new URL('../bench/results/summary.json', import.meta.url), 'utf8'));
  assert.deepEqual((bundle.match(/[a-f0-9]{64}/g) ?? []).filter((value) => value !== corpusSha256), []);
});

test('demo-login mode isolates verified sessions while bounding unverified and rotated-cookie traffic', async (t) => {
  const sessions = new Map();
  const memoryStore = {
    kind: 'memory',
    async openSession(workspace, id, identity) { sessions.set(`${workspace}:${id}`, identity); },
    async session(workspace, id) { return sessions.get(`${workspace}:${id}`); },
    async closeSession(workspace, id) { sessions.delete(`${workspace}:${id}`); },
    async run(_actor, fn) { return fn({ sources: [], changes: [], discoveries: [], events: [], disclosures: [] }); },
  };
  const { call, login } = await serve(t, demoEnv(), memoryStore);
  const alice = await login('buyer');
  const bob = await login('planner');

  // Exhaust Alice's 150/min verified-session budget (login used 1 request: GET /state).
  for (let i = 0; i < 149; i += 1) {
    assert.equal((await call(alice, 'state', undefined, 'GET', { 'X-Forwarded-For': `10.0.0.${i % 200}` })).status, 200);
  }
  assert.equal((await call(alice, 'state', undefined, 'GET', { 'X-Forwarded-For': '10.0.1.1' })).status, 429);

  // Bob's separate verified session still has its full budget, and new sign-ins succeed.
  assert.equal((await call(bob, 'state')).status, 200);
  const carol = await login('reviewer');
  assert.equal((await call(carol, 'state')).status, 200);

  // Rotating forged/unsigned cookies hits the 150/min unverified ceiling (not separate buckets).
  for (let i = 0; i < 147; i += 1) {
    const forged = { cookie: `nexus_prism=${randomUUID()}.${'A'.repeat(43)}` };
    const res = await call(forged, 'state', undefined, 'GET', { 'X-Forwarded-For': `192.0.2.${i % 250}` });
    assert.equal(res.status, 401);
  }
  const blocked = await call({ cookie: `nexus_prism=${randomUUID()}.${'B'.repeat(43)}` }, 'state', undefined, 'GET', { 'X-Forwarded-For': '198.51.100.99' });
  assert.equal(blocked.status, 429);

  // Rotating sign-in cookies hits the bounded shared sign-in ceiling (60 unverified / 120 aggregate).
  let signIn429 = false;
  let rotatingCookie = bob.cookie;
  for (let i = 0; i < 125; i += 1) {
    const res = await call({ cookie: rotatingCookie }, 'session', { identity: 'buyer' }, 'POST', { 'X-Forwarded-For': `203.0.113.${i % 250}` });
    if (res.status === 429) {
      signIn429 = true;
      break;
    }
    assert.equal(res.status, 201);
    rotatingCookie = res.cookie.split(';')[0];
  }
  assert.equal(signIn429, true);

  // Non-demo-login mode keeps the existing 150/min shared IP limit.
  const legacy = await serve(t, { DEMO_MODE: 'true' }, {
    kind: 'memory',
    async run(_workspace, fn) { return fn({ sources: [], changes: [], discoveries: [], events: [] }); },
  });
  for (let i = 0; i < 150; i += 1) {
    assert.equal((await legacy.call(undefined, 'state', undefined, 'GET', { 'X-Forwarded-For': `10.1.0.${i}` })).status, 200);
  }
  assert.equal((await legacy.call(undefined, 'state', undefined, 'GET', { 'X-Forwarded-For': '10.1.1.1' })).status, 429);
});
