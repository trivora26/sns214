import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import pg from 'pg';
import { empty, ingest, review } from '../src/domain.js';
import { createApp } from '../src/server.js';
import { createStore } from '../src/store.js';

const database = process.env.TEST_DATABASE_URL;
const restrictedOnly = { skip: !database };

test('private API confines source, decision, Radar and dependency review data to the caller workspace', restrictedOnly, async (t) => {
  const suffix = randomUUID();
  const accounts = [
    { id: 'author', workspace: `gate-a-${suffix}`, role: 'reviewer' },
    { id: 'reviewer-1', workspace: `gate-a-${suffix}`, role: 'reviewer' },
    { id: 'reviewer-2', workspace: `gate-a-${suffix}`, role: 'reviewer' },
    { id: 'other-workspace', workspace: `gate-b-${suffix}`, role: 'reviewer' },
  ].map((entry) => {
    const token = randomBytes(32).toString('hex');
    return { ...entry, token, tokenHash: createHash('sha256').update(token).digest('hex') };
  });
  const store = createStore(database);
  const server = createApp({
    DEMO_MODE: 'false', DATABASE_URL: database,
    NEXUS_ACCOUNTS: JSON.stringify(accounts.map(({ token, ...entry }) => entry)),
  }, store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  });

  const request = async (account, path, body) => {
    const headers = { 'Content-Type': 'application/json', 'X-Nexus-Request': '1' };
    if (account) headers.Authorization = `Bearer ${account.token}`;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    });
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    return { status: response.status, body: await response.json() };
  };
  const add = async (account, payload) => {
    const result = await request(account, 'ingest', payload);
    assert.equal(result.status, 200, result.body.error);
    return result.body.source;
  };
  const [author, reviewerOne, reviewerTwo, other] = accounts;
  const policy = await add(author, { title: 'Mantis valve policy', kind: 'policy', text: 'Mantis valve reserve is thirteen.' });
  const decision = await add(author, {
    title: 'Mantis decision', kind: 'decision', text: 'Reserve thirteen valves.', dependencies: [policy.id],
  });
  await add(author, { title: 'Atlas incident', kind: 'incident', project: 'Atlas', text: 'Concurrent token refresh timeout. Resolution: use a single-flight lock.' });
  await add(author, { title: 'Beryl issue', kind: 'issue', project: 'Beryl', text: 'Concurrent credential renewal stalls.' });
  await add(other, { title: 'Cobalt decision', kind: 'decision', text: 'Cobalt requires bridge access.' });

  assert.equal((await request(null, 'state')).status, 401);
  const authorState = (await request(author, 'state')).body;
  assert.equal(authorState.discoveries.length, 1);
  assert.equal((await request(other, `discoveries/${authorState.discoveries[0].id}/feedback`, { value: 'useful' })).status, 404);
  const outside = (await request(other, 'state')).body;
  assert.deepEqual(outside.sources.map(({ title }) => title), ['Cobalt decision']);
  assert.deepEqual(outside.discoveries, []);
  assert.deepEqual(outside.changes, []);
  assert.equal((await request(other, `sources/${policy.id}/versions/${policy.current}`)).status, 404);
  assert.equal((await request(other, 'ask', { query: 'Mantis valve reserve' })).body.mode, 'abstained');
  assert.equal((await request(other, 'ingest', { title: 'Foreign link', kind: 'decision', text: 'Reference an out-of-workspace policy.', dependencies: [policy.id] })).status, 400);

  const result = await request(author, 'ingest', { sourceId: policy.id, text: 'Mantis valve reserve is eight.' });
  assert.equal(result.status, 200, result.body.error);
  const { change } = result.body;
  assert.deepEqual(change.affected.map((hit) => hit.path), [[policy.id, decision.id]]);
  const path = `changes/${change.id}/review`;
  const actions = { [decision.id]: { status: 'updated', text: 'Reserve eight valves.' } };
  const payload = { outcome: 'approved', note: 'Confirmed by the reviewer.', actions };
  assert.equal((await request(other, path, payload)).status, 404);
  assert.deepEqual((await request(other, 'state')).body.changes, []);
  assert.equal((await request(author, path, payload)).status, 403);
  const race = await Promise.all([request(reviewerOne, path, payload), request(reviewerTwo, path, payload)]);
  assert.deepEqual(race.map(({ status }) => status).sort(), [200, 409]);
  const final = (await request(author, 'state')).body;
  assert.equal(final.changes[0].status, 'approved');
  assert.equal(final.events.filter(({ action }) => action === 'Memory PR approved').length, 1);
  assert.equal(final.sources.find(({ id }) => id === decision.id).versions.length, 2);
  assert.equal((await request(author, `sources/${policy.id}/versions/${policy.current}`)).body.version.text, policy.versions[0].text);

  const next = await request(author, 'ingest', { sourceId: policy.id, text: 'Mantis valve reserve is six.' });
  assert.equal(next.status, 200);
  const nextPath = `changes/${next.body.change.id}/review`;
  assert.equal((await request(reviewerOne, nextPath, { outcome: 'rejected', note: 'Unverified proposal.' })).status, 200);
  assert.equal((await request(reviewerTwo, nextPath, payload)).status, 409);
  const current = (await request(author, 'ask', { query: 'Mantis valve reserve' })).body;
  assert.match(current.citations[0].quote, /eight/);
});

test('restricted database login actually enforces forced RLS on reads and writes', restrictedOnly, async (t) => {
  const connection = new pg.Client({ connectionString: database });
  await connection.connect();
  t.after(() => connection.end());
  const { rows: [role] } = await connection.query(`
    SELECT current_user AS name, rolsuper, rolbypassrls,
           relrowsecurity, relforcerowsecurity,
           pg_has_role(current_user, relowner, 'MEMBER') AS owner_member
    FROM pg_roles CROSS JOIN pg_class
    WHERE rolname = current_user AND pg_class.oid = 'neural_nexus.workspaces'::regclass`);
  assert.equal(role.rolsuper, false, `${role.name} cannot be a superuser`);
  assert.equal(role.rolbypassrls, false);
  assert.equal(role.owner_member, false);
  assert.equal(role.relrowsecurity, true);
  assert.equal(role.relforcerowsecurity, true);
  t.diagnostic(`tested PostgreSQL RLS with ${role.name}`);

  const a = `db-a-${randomUUID()}`;
  const b = `db-b-${randomUUID()}`;
  const select = (id) => connection.query('SELECT id FROM neural_nexus.workspaces WHERE id=$1', [id]);
  const setContext = (id) => connection.query("SELECT set_config('nexus.workspace', $1, true)", [id]);
  await connection.query('BEGIN');
  try {
    await setContext(b);
    await connection.query('INSERT INTO neural_nexus.workspaces(id, state) VALUES ($1, $2)', [b, { sources: [] }]);
    assert.equal((await select(b)).rowCount, 1);
    await setContext('');
    assert.equal((await connection.query('SELECT id FROM neural_nexus.workspaces')).rowCount, 0);
    await setContext(a);
    assert.equal((await select(b)).rowCount, 0);
    assert.equal((await connection.query('UPDATE neural_nexus.workspaces SET state=$1 WHERE id=$2', [{ changed: true }, b])).rowCount, 0);
    await connection.query('SAVEPOINT foreign_write');
    await assert.rejects(
      connection.query('INSERT INTO neural_nexus.workspaces(id, state) VALUES ($1, $2)', [`foreign-${randomUUID()}`, {}]),
      { code: '42501' },
    );
    await connection.query('ROLLBACK TO SAVEPOINT foreign_write');
    await setContext(b);
    assert.deepEqual((await connection.query('SELECT state FROM neural_nexus.workspaces WHERE id=$1', [b])).rows[0].state, { sources: [] });
  } finally {
    await connection.query('ROLLBACK');
  }
});

test('Knowledge CI preserves duplicate changes and shortest paths beyond eight hops', () => {
  const workspace = empty();
  const author = { id: 'release author', role: 'contributor' };
  const reviewer = { id: 'release reviewer', role: 'reviewer' };
  const record = (title, text, deps = []) => ingest(workspace, author, { title, text, dependencies: deps, kind: 'decision' }).source;
  const root = record('Policy root', 'Use one retry. Use one retry. Escalate recurring requests.');
  const chain = [root];
  for (let index = 1; index <= 11; index += 1) {
    chain.push(record(`Dependent ${index}`, `Deployment note ${index}.`, [chain.at(-1).id]));
  }
  const shortcut = record('Alternative path', 'Use the deployment charter.', [root.id, chain.at(-1).id]);
  root.dependencies.push(shortcut.id); // A legacy cycle, impossible through new-source selection.
  const { change } = ingest(workspace, author, { sourceId: root.id, text: 'Use one retry. Escalate recurring requests.' });

  assert.equal(change.delta.removed.filter(({ quote }) => quote === 'Use one retry.').length, 1);
  assert.equal(change.affected.length, 12);
  assert.deepEqual(change.affected.find(({ sourceId }) => sourceId === chain.at(-1).id).path, chain.map(({ id }) => id));
  assert.deepEqual(change.affected.find(({ sourceId }) => sourceId === shortcut.id).path, [root.id, shortcut.id]);
  assert.throws(() => review(workspace, reviewer, change.id, { outcome: 'approved', note: 'Missing required dispositions.' }), { status: 400 });
  assert.equal(root.current, root.versions[0].id);
});

test('Knowledge CI distinguishes formatting from reordering source instructions', () => {
  const workspace = empty();
  const author = { id: 'sequence writer', role: 'contributor' };
  const reviewer = { id: 'sequence reviewer', role: 'reviewer' };
  const root = ingest(workspace, author, { title: 'Ordering policy', kind: 'policy', text: 'Pause writes. Verify snapshots.' }).source;
  const child = ingest(workspace, author, {
    title: 'Restore guide', kind: 'runbook', text: 'Follow the ordering policy.', dependencies: [root.id],
  }).source;
  const formatting = ingest(workspace, author, { sourceId: root.id, text: 'Pause   writes.\n\nVerify snapshots.' }).change;
  assert.deepEqual(formatting.affected, []);
  review(workspace, reviewer, formatting.id, { outcome: 'approved', note: 'Whitespace formatting only.' });
  const reordered = ingest(workspace, author, { sourceId: root.id, text: 'Verify snapshots. Pause writes.' }).change;
  assert.deepEqual(reordered.affected.map(({ sourceId }) => sourceId), [child.id]);
  assert.deepEqual(reordered.affected[0].path, [root.id, child.id]);
});

test('Radar does not surface a packaging issue or same-project incident', () => {
  const workspace = empty();
  const actor = { id: 'radar test' };
  const add = (title, kind, project, text) => ingest(workspace, actor, { title, kind, project, text });
  add('Token refresh timeout', 'incident', 'Alpha', 'Concurrent authentication refresh caused token timeouts. Resolution: use a single-flight lock.');
  add('Archive packaging', 'issue', 'Beta', 'Archive packaging fails when a release exceeds its maximum artifact size.');
  add('Renewal stalls in Alpha', 'issue', 'Alpha', 'Concurrent credential renewal stalls.');
  assert.deepEqual(workspace.discoveries, []);
  add('Renewal stalls in Beta', 'issue', 'Beta', 'Concurrent credential renewal stalls.');
  assert.equal(workspace.discoveries.length, 1);
  assert.match(workspace.discoveries[0].solution.quote, /single-flight/);
});
