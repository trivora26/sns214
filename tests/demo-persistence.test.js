import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../src/server.js';
import { createDemoStore, createStore } from '../src/store.js';
import { demo, demoReviewer, diff, impact, ingest, passages, review } from '../src/domain.js';
import { createApiAdapter, hostedEnv } from '../cloud/adapter.ts';
import knowledgeci from '../cloud/knowledge-ci.ts';

// Optional: a migrated database reached as the neural_nexus_demo_app login.
const database = process.env.TEST_DEMO_DATABASE_URL;
const secret = 'demo-persistence-test-secret-0123456789';
const sign = (value) => createHmac('sha256', secret).update('neural-nexus:demo:v1:' + value).digest('base64url');

async function launch(t, store, env = {}) {
  const server = createApp({ DEMO_SESSION_SECRET: secret, ...env }, store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function client(jar = {}) {
  return async (base, path, body) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Nexus-Request': '1', ...(body && { 'Content-Type': 'application/json' }), ...(jar.cookie && { cookie: jar.cookie }) },
      body: body && JSON.stringify(body),
    });
    const set = response.headers.get('set-cookie');
    if (set) jar.cookie = set.split(';')[0];
    return { status: response.status, data: await response.json(), set };
  };
}

const ids = (state) => state.sources.map((source) => source.id);
const approval = (state, change) => ({
  outcome: 'approved', note: 'Verified.',
  actions: Object.fromEntries(change.affected.map((hit) => [hit.sourceId, { status: 'confirmed valid' }])),
});

test('the first access of any kind persists the seed for every instance', async (t) => {
  const store = createStore();
  const [a, b] = [await launch(t, store), await launch(t, store)];
  const visitor = client();
  const asked = await visitor(a, '/api/ask', { query: 'production retry limit' });
  const state = await visitor(b, '/api/state');
  assert.equal(state.set, null);
  assert.ok(ids(state.data).includes(asked.data.citations[0].sourceId));
  const failing = client();
  assert.equal((await failing(a, `/api/changes/${randomUUID()}/review`, { outcome: 'rejected', note: 'x' })).status, 404);
  assert.deepEqual(ids((await failing(a, '/api/state')).data), ids((await failing(b, '/api/state')).data));
});

test('session cookies are signed, expire on a fixed schedule and isolate visitors', async (t) => {
  const base = await launch(t, createStore());
  const hosted = await launch(t, createStore(), { NODE_ENV: 'production' });
  const { set } = await client()(hosted, '/api/state');
  assert.match(set, /^__Host-nexus_demo=/);
  for (const flag of [/; HttpOnly/, /; Secure/, /; SameSite=Strict/, /; Path=\/(;|$)/, /; Max-Age=86400/]) assert.match(set, flag);
  assert.doesNotMatch(set, /Domain=/);
  const short = await launch(t, createStore(), { DEMO_SESSION_TTL_SECONDS: '600' });
  assert.match((await client()(short, '/api/state')).set, /; Max-Age=600/);
  assert.throws(() => createApp({ DEMO_SESSION_TTL_SECONDS: '86401' }), /DEMO_SESSION_TTL_SECONDS/);

  const jar = {};
  const first = await client(jar)(base, '/api/state');
  const [id, expiry, signature] = jar.cookie.split('=')[1].split('.');
  assert.equal(signature, sign(`${id}.${expiry}`));
  const now = Math.floor(Date.now() / 1000);
  assert.ok(Math.abs(Number(expiry) - now - 86_400) < 5);
  assert.equal((await client(jar)(base, '/api/state')).set, null);
  const rejected = [
    `${id}.${Number(expiry) + 60}.${signature}`,
    `${id}.${now - 1}.${sign(`${id}.${now - 1}`)}`,
    `${id}.${now + 200_000}.${sign(`${id}.${now + 200_000}`)}`,
    `${id}.${sign(id)}`,
  ];
  for (const value of rejected) {
    const next = await client({ cookie: `nexus_demo=${value}` })(base, '/api/state');
    assert.ok(next.set, value);
    assert.ok(!next.set.includes(id));
    assert.notDeepEqual(ids(next.data), ids(first.data));
  }
});

test('hosted mode fails closed without a restricted demo DSN', async () => {
  const owner = 'postgres://owner:private@db.invalid/app';
  const cloud = { NODE_ENV: 'production', CLOUD_DEMO: 'true', DEMO_SESSION_SECRET: secret };
  assert.throws(() => createApp(cloud), /DEMO_DATABASE_URL/);
  assert.throws(() => createApp({ ...cloud, DATABASE_URL: owner }), /DEMO_DATABASE_URL/);
  assert.throws(() => createDemoStore(owner), /neural_nexus_demo_app/);
  assert.throws(() => createDemoStore('postgres:///app'), /neural_nexus_demo_app/);
  assert.throws(() => createDemoStore('postgres://neural_nexus_demo_app@db.invalid/app?user=owner'), /neural_nexus_demo_app/);
  assert.deepEqual(Object.keys(hostedEnv({ DATABASE_URL: owner, PGPASSWORD: 'private' })).sort(),
    ['CLOUD_DEMO', 'DEMO_DATABASE_URL', 'DEMO_SESSION_SECRET', 'DEMO_SESSION_TTL_SECONDS', 'NODE_ENV']);
  const api = createApiAdapter(() => createApp(cloud));
  const response = await api(new Request('https://example.invalid/health'));
  assert.equal(response.status, 503);
});

test('the shared adapter carries sessions and Knowledge CI keeps its public preview', async () => {
  const api = createApiAdapter(() => createApp({ DEMO_SESSION_SECRET: secret }, createStore()));
  const first = await api(new Request('https://example.invalid/api/state'));
  assert.equal(first.status, 200);
  assert.equal(first.headers.getSetCookie().length, 1);
  const cookie = first.headers.getSetCookie()[0].split(';')[0];
  const proposed = await api(new Request('https://example.invalid/api/demo/propose', { method: 'POST', headers: { cookie, 'X-Nexus-Request': '1' } }));
  assert.equal((await proposed.json()).change.by, 'Demo contributor');
  const oversized = await api(new Request('https://example.invalid/api/ingest', { method: 'POST', body: new Uint8Array(5_200_001) }));
  assert.equal(oversized.status, 413);
  for (const path of ['/', '/preview']) {
    const preview = await knowledgeci.fetch(new Request(`https://example.invalid${path}`));
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get('set-cookie'), null);
    assert.equal((await preview.json()).affected.length, 3);
  }
  assert.equal((await knowledgeci.fetch(new Request('https://example.invalid/', { method: 'POST' }))).status, 405);
});

test('proposers cannot approve their own change', () => {
  const state = demo();
  const policy = state.sources[0];
  const { change } = ingest(state, demoReviewer, { sourceId: policy.id, text: 'Production retry limit is now two.' });
  assert.throws(() => review(state, demoReviewer, change.id, approval(state, change)), { status: 403 });
  assert.equal(policy.current, change.base);
  const other = { id: 'Second reviewer', role: 'reviewer' };
  assert.throws(() => review(state, { ...other, role: 'contributor' }, change.id, approval(state, change)), { status: 403 });
  change.at = new Date(Date.now() + 60_000).toISOString();
  assert.equal(review(state, other, change.id, approval(state, change)).reviewedAt, change.at);
});

test('materiality counts duplicates and separates wrapping from reordering and structure', () => {
  const delta = (before, after) => diff({ text: before }, { text: after });
  assert.equal(delta('The limit is five. It applies\nto deployments.', 'The limit  is five.\nIt applies to deployments.').kind, 'formatting');
  const repeated = delta('Retry once. Retry once. Stop.', 'Retry once. Stop.');
  assert.deepEqual([repeated.kind, repeated.removed.length, repeated.added.length], ['content', 1, 0]);
  assert.equal(delta('Drain traffic. Restart the node.', 'Restart the node. Drain traffic.').kind, 'reordered');
  assert.equal(delta('- retry\n  - once', '- retry\n- once').kind, 'structural');
  assert.equal(delta('Drain traffic. Restart.', 'Drain traffic.\n\nRestart.').kind, 'structural');
  assert.equal(delta('```\na b\n```', '```\na  b\n```').kind !== 'formatting', true);
  assert.ok(passages({ text: `${'a'.repeat(559)}😀 tail` }).every((entry) => entry.quote.isWellFormed()));

  const state = demo();
  const policy = state.sources[0];
  const author = { id: 'Author', role: 'contributor' };
  const wrapped = ingest(state, author, { sourceId: policy.id, text: policy.versions[0].text.replace(' This', '\nThis') });
  assert.deepEqual(wrapped.change.affected, []);
  review(state, demoReviewer, wrapped.change.id, { outcome: 'approved', note: 'Wrapping only.' });
  const swapped = ingest(state, author, { sourceId: policy.id, text: 'This limit applies to failed deployment requests. Production retry limit is five.' });
  assert.equal(swapped.change.delta.kind, 'reordered');
  assert.equal(swapped.change.affected.length, 3);
});

test('impact walks the whole graph by shortest paths and refuses a partial result', () => {
  const node = (id, ...dependencies) => ({ id, dependencies, current: 'v', status: 'active', versions: [{ id: 'v' }] });
  const chain = Array.from({ length: 30 }, (_, index) => node(`n${index}`, ...(index ? [`n${index - 1}`] : [])));
  assert.equal(impact({ sources: chain }, 'n0').length, 29);
  chain[0].dependencies = ['n29'];
  chain[20].dependencies.push('n0');
  const affected = impact({ sources: chain }, 'n0');
  assert.equal(affected.length, 29);
  assert.deepEqual(affected.find((hit) => hit.sourceId === 'n20').path, ['n0', 'n20']);
  assert.throws(() => impact({ sources: [node('a'), node('b', 'a', 'missing')] }, 'a'), { status: 409 });
  assert.throws(() => impact({ sources: [node('a'), { ...node('b', 'a'), current: 'gone' }] }, 'a'), { status: 409 });
});

test('durable demo state is shared and serialized across instances', { skip: !database }, async (t) => {
  const stores = [createDemoStore(database), createDemoStore(database)];
  t.after(() => Promise.all(stores.map((store) => store.close())));
  const [a, b] = [await launch(t, stores[0]), await launch(t, stores[1])];
  assert.deepEqual((await client()(a, '/health')).data, { status: 'ok', storage: 'postgres' });

  const now = Math.floor(Date.now() / 1000);
  const token = `${randomUUID()}.${now + 600}`;
  const visitor = client({ cookie: `nexus_demo=${token}.${sign(token)}` });
  const first = await Promise.all([a, b, a, b].map((base) => visitor(base, '/api/state')));
  for (const entry of first) assert.deepEqual(ids(entry.data), ids(first[0].data));

  const proposals = await Promise.all([a, b].map((base) => visitor(base, '/api/demo/propose', {})));
  assert.equal(proposals[0].data.change.id, proposals[1].data.change.id);
  const { change } = proposals[0].data;
  const reviews = await Promise.all([a, b].map((base) => visitor(base, `/api/changes/${change.id}/review`, approval(first[0].data, change))));
  assert.deepEqual(reviews.map((entry) => entry.status), [200, 200]);
  const approved = await visitor(b, '/api/state');
  assert.equal(approved.data.events.filter((event) => event.action === 'Memory PR approved').length, 1);

  const other = client();
  assert.equal((await other(b, `/api/changes/${change.id}/review`, approval(first[0].data, change))).status, 404);
  assert.equal((await visitor(a, '/api/demo/reset', {})).status, 200);
  const reset = await visitor(b, '/api/state');
  assert.equal(reset.data.changes.length, 0);
  assert.notDeepEqual(ids(reset.data), ids(first[0].data));
  assert.equal((await visitor(b, `/api/changes/${change.id}/review`, { outcome: 'rejected', note: 'Gone.' })).status, 404);

  const emoji = await visitor(a, '/api/ingest', { title: 'Long note', kind: 'report', text: `${'a'.repeat(559)}😀 tail` });
  assert.equal(emoji.status, 200);
  assert.equal((await visitor(a, '/api/ingest', { title: 'Bad', kind: 'report', text: 'nul\u0000byte' })).status, 400);
});

test('the demo login is confined to its own unexpired row and bounded capacity', { skip: !database }, async (t) => {
  const pool = new pg.Pool({ connectionString: database, max: 1 });
  const connection = await pool.connect();
  t.after(() => {
    connection.release();
    return pool.end();
  });
  const as = async (id, sql, values) => {
    await connection.query('BEGIN');
    try {
      await connection.query("SELECT set_config('nexus.demo_workspace', $1, true)", [id]);
      const result = await connection.query(sql, values);
      await connection.query('COMMIT');
      return result;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    }
  };
  const create = async (id, seconds) => (await as(id,
    "SELECT neural_nexus_demo.create_workspace('{}'::jsonb, now() + make_interval(secs => $1)) AS outcome", [seconds])).rows[0].outcome;
  const own = randomUUID();
  assert.equal(await create(own, 600), 'ready');
  assert.equal(await create(randomUUID(), -1), 'expired');
  assert.equal((await as(own, 'SELECT id FROM neural_nexus_demo.workspaces')).rowCount, 1);
  assert.equal((await as(randomUUID(), 'SELECT id FROM neural_nexus_demo.workspaces')).rowCount, 0);
  await assert.rejects(as(own, "INSERT INTO neural_nexus_demo.workspaces(id, state, expires_at) VALUES ($1, '{}', now())", [own]), { code: '42501' });
  await assert.rejects(as(own, 'DELETE FROM neural_nexus_demo.workspaces'), { code: '42501' });
  await assert.rejects(as(own, "UPDATE neural_nexus_demo.workspaces SET expires_at = now() + interval '1 year'"), { code: '42501' });
  await assert.rejects(as(own, "UPDATE neural_nexus_demo.workspaces SET state = jsonb_build_object('x', repeat('x', 2100000))"), { code: '23514' });
  await assert.rejects(connection.query('SELECT 1 FROM neural_nexus.workspaces'), { code: '42501' });

  // Short-lived fillers reach the limit, then expire and are cleaned up.
  const until = Date.now() + 4000;
  let admitted = 0;
  let outcome = 'ready';
  while (outcome === 'ready' && admitted <= 200) {
    outcome = await create(randomUUID(), Math.max(0.5, (until - Date.now()) / 1000));
    if (outcome === 'ready') admitted += 1;
  }
  assert.equal(outcome, 'full');
  assert.ok(admitted > 0 && admitted < 200);
  assert.equal(await create(own, 600), 'ready');
  await new Promise((resolve) => setTimeout(resolve, until - Date.now() + 700));
  assert.equal(await create(randomUUID(), 5), 'ready');
});
