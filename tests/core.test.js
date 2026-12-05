import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/server.js';
import { createStore } from '../src/store.js';
import { answer, modelConfig } from '../src/model.js';

const keys = { writer: 'writer-fixture-key-for-neural-nexus-tests', reviewer: 'reviewer-fixture-key-for-neural-nexus-tests', outside: 'outside-fixture-key-for-neural-nexus-tests' };

async function launch(t, mode = 'demo') {
  const database = process.env.TEST_DATABASE_URL;
  const privateMode = mode === 'private';
  const suffix = randomUUID();
  const configured = Object.entries(keys).map(([id, value]) => ({
    id, role: id === 'writer' ? 'contributor' : 'reviewer', workspace: id === 'outside' ? `outside-${suffix}` : `core-${suffix}`,
    tokenHash: createHash('sha256').update(value).digest('hex'),
  }));
  const store = createStore(database);
  const app = createApp(privateMode ? { DEMO_MODE: 'false', DATABASE_URL: database, NEXUS_ACCOUNTS: JSON.stringify(configured) } : {}, store);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  });
  return (actor) => {
    let cookie;
    return async (path, body, method = body ? 'POST' : 'GET') => {
      const headers = { 'X-Nexus-Request': '1' };
      if (actor) headers.Authorization = `Bearer ${keys[actor]}`;
      if (cookie) headers.cookie = cookie;
      if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method, headers, body: body instanceof FormData ? body : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return { status: response.status, data: await response.json() };
    };
  };
}

const find = (response, name) => response.data.sources.find((source) => source.title.startsWith(name));
const requestState = (client) => client('/api/state');
const reviewerActions = (change, state) => Object.fromEntries(change.affected.map((entry) => {
  const affected = state.sources.find((source) => source.id === entry.sourceId);
  const original = affected.versions.find((version) => version.id === entry.base);
  return [entry.sourceId, { status: 'updated', text: original.text.replaceAll('five', 'two') }];
}));

test('retry policy 5 → 2 preserves evidence and requires an atomic human review', async (t) => {
  const connect = await launch(t);
  const client = connect();
  const outside = connect();
  const initial = await requestState(client);
  const policy = find(initial, 'Production retry policy');
  const { data: proposal } = await client('/api/demo/propose', {});
  const { change } = proposal;
  const labels = change.affected.map((entry) => initial.data.sources.find((source) => source.id === entry.sourceId).title.split(' · ')[0]);
  assert.deepEqual(labels, ['Decision A', 'Runbook B', 'Project C']);
  assert.deepEqual(change.affected.map((entry) => entry.path.length), [2, 2, 3]);
  const ids = new Map(initial.data.sources.map((source) => [source.id, source]));
  for (const { path } of change.affected) {
    for (let index = 1; index < path.length; index += 1) assert.ok(ids.get(path[index]).dependencies.includes(path[index - 1]));
  }
  assert.match(change.delta.removed[0].quote, /five/);
  assert.match(change.delta.added[0].quote, /two/);
  const repeated = await client('/api/demo/propose', {});
  assert.equal(repeated.data.change.id, change.id);
  const pendingEvidence = await client(`/api/sources/${policy.id}/versions/${change.proposed}`);
  assert.equal(pendingEvidence.data.status, 'proposed');
  const question = { query: 'What is the current production retry limit?' };
  const before = await client('/api/ask', question);
  assert.match(before.data.citations[0].quote, /five/);
  assert.equal(before.data.citations[0].underReview, true);
  const invalid = await client(`/api/changes/${change.id}/review`, { outcome: 'approved', note: 'Missing dispositions' });
  assert.equal(invalid.status, 400);
  assert.equal(find(await requestState(client), 'Production retry policy').current, policy.current);
  await requestState(outside);
  assert.equal((await outside(`/api/changes/${change.id}/review`, { outcome: 'approved', note: 'Foreign review' })).status, 404);
  assert.equal((await outside(`/api/sources/${policy.id}/versions/${policy.current}`)).status, 404);
  const review = { outcome: 'approved', actions: reviewerActions(change, initial.data), note: 'Updated all affected deployment guidance.' };
  const attempts = await Promise.all([
    client(`/api/changes/${change.id}/review`, review),
    client(`/api/changes/${change.id}/review`, review),
  ]);
  assert.deepEqual(attempts.map((entry) => entry.status), [200, 200]);
  const approved = await requestState(client);
  assert.equal(approved.data.events.filter((entry) => entry.action === 'Memory PR approved').length, 1);
  assert.equal(approved.data.changes[0].status, 'approved');
  for (const name of ['Decision A', 'Runbook B', 'Project C']) {
    const affected = find(approved, name);
    assert.equal(affected.versions.length, 2);
    assert.equal(affected.versions[0].text, find(initial, name).versions[0].text);
    assert.match(affected.versions[1].text, /two/);
  }
  assert.deepEqual((await client(`/api/sources/${policy.id}/versions/${policy.current}`)).data.version, policy.versions[0]);
  const current = await client('/api/ask', question);
  assert.match(current.data.citations[0].quote, /two/);
  assert.equal(current.data.citations[0].underReview, false);
  const history = await client('/api/ask', { ...question, history: true });
  assert.ok(history.data.citations.some((entry) => /five/.test(entry.quote)));
  for (const entry of history.data.citations) {
    const { data } = await client(`/api/sources/${entry.sourceId}/versions/${entry.versionId}`);
    assert.equal(data.version.text.slice(entry.start, entry.end), entry.quote);
  }
});

test('stale impact blocks approval and rejection preserves current guidance', async (t) => {
  const client = (await launch(t))();
  const policy = find(await requestState(client), 'Production retry policy');
  const { data: { change } } = await client('/api/demo/propose', {});
  await client('/api/ingest', { title: 'New deployment checklist', kind: 'runbook', text: 'Use five retries.', dependencies: [policy.id] });
  assert.equal((await client(`/api/changes/${change.id}/review`, { outcome: 'approved', note: 'Stale' })).status, 409);
  assert.equal((await client(`/api/changes/${change.id}/review`, { outcome: 'rejected', note: 'Refresh impact.' })).status, 200);
  const state = await requestState(client);
  assert.equal(find(state, 'Production retry policy').current, policy.current);
  assert.equal(state.data.changes[0].status, 'rejected');
  const rejected = await client(`/api/sources/${policy.id}/versions/${change.proposed}`);
  assert.equal(rejected.data.status, 'rejected');
  const preflight = await client('/api/preflight', { proposed: 'Production retry limit' });
  assert.ok(preflight.data.evidence.every((entry) => entry.versionStatus !== 'rejected'));
});

test('Radar surfaces the Alpha incident from the Beta issue and records feedback', async (t) => {
  const client = (await launch(t))();
  const { data: state } = await requestState(client);
  assert.equal(state.discoveries.length, 1);
  const discovery = state.discoveries[0];
  assert.equal(state.sources.find((source) => source.id === discovery.incident).project, 'Alpha');
  assert.equal(state.sources.find((source) => source.id === discovery.issue).project, 'Beta');
  assert.match(discovery.solution.quote, /single-flight/);
  assert.equal((await client(`/api/discoveries/${discovery.id}/feedback`, { value: 'useful' })).data.feedback, 'useful');
  await client(`/api/discoveries/${discovery.id}/feedback`, { value: 'useful' });
  assert.equal((await requestState(client)).data.events.filter((entry) => entry.action === 'Radar feedback').length, 1);
  assert.equal((await client('/api/ask', { query: 'Who owns payroll reconciliation for the Singapore office?' })).data.mode, 'abstained');
});

test('document extraction handles TXT, Markdown, DOCX and PDF and rejects unsupported formats', async (t) => {
  const client = (await launch(t))();
  await requestState(client);
  const send = (blob, name, title) => {
    const data = new FormData();
    data.append('file', blob, name);
    data.append('metadata', JSON.stringify({ title, kind: 'report' }));
    return client('/api/ingest', data);
  };
  assert.equal((await send(new Blob(['Daily operational notes.']), 'daily.txt', 'Day one')).status, 200);
  const brief = await readFile(new URL('./fixtures/brief.docx', import.meta.url));
  const word = await send(new Blob([brief]), 'brief.docx', 'Credential memo');
  assert.equal(word.status, 200, word.data.error);
  assert.match(word.data.source.versions[0].text, /coordination window/);
  assert.equal((await send(new Blob(['# Test\nDeployment record.']), 'memo.md', 'Deployment notes')).status, 200);
  const { status, data } = await send(new Blob([await readFile(new URL('../PROJECT%20ECHO.pdf', import.meta.url))]), 'challenge.pdf', 'TRIVORA');
  assert.equal(status, 200, data.error);
  assert.match(data.source.versions[0].text, /TRIVORA/);
  assert.equal((await send(new Blob(['<?php']), 'invalid.php', 'Unsupported')).status, 415);
});

test('model-selected citations are constrained to retrieved evidence and hosted inference is opt-in', async () => {
  const evidence = [{ id: 1, title: 'Source', quote: 'The policy limit is two.' }];
  const config = { name: 'fixture', url: 'https://example.invalid/' };
  const provider = (value) => async () => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
  assert.equal((await answer('What is the limit?', evidence, config, provider([1]))).mode, 'model-selected');
  assert.deepEqual((await answer('What is the limit?', evidence, config, provider([999]))).citations, evidence);
  assert.equal(modelConfig({ HF_MODEL: 'model', HF_TOKEN: 'fixture' }), undefined);
  assert.equal(modelConfig({ HF_MODEL: 'model', HF_TOKEN: 'fixture', ALLOW_HOSTED_INFERENCE: 'true' }).name, 'model');
});

test('private Postgres identities enforce roles and isolate organizations', { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const connect = await launch(t, 'private');
  const writer = connect('writer');
  const reviewer = connect('reviewer');
  const outsider = connect('outside');
  const initial = await writer('/api/ingest', { title: 'Private policy', kind: 'policy', text: 'Ironwood security reserve is thirteen.' });
  assert.equal(initial.status, 200);
  const { data: { change } } = await writer('/api/ingest', { sourceId: initial.data.source.id, text: 'Ironwood security reserve is eight.' });
  const review = { outcome: 'approved', note: 'Checked the reserve ledger.' };
  assert.equal((await writer(`/api/changes/${change.id}/review`, review)).status, 403);
  assert.equal((await outsider(`/api/changes/${change.id}/review`, review)).status, 404);
  assert.equal((await outsider('/api/ask', { query: 'Ironwood security reserve' })).data.mode, 'abstained');
  assert.equal((await reviewer(`/api/changes/${change.id}/review`, review)).status, 200);
  assert.match((await reviewer('/api/ask', { query: 'Ironwood security reserve' })).data.citations[0].quote, /eight/);
  assert.equal((await connect()('/api/state')).status, 401);
});

test('preflight links relevant open reviews and includes historical evidence', async (t) => {
  const client = (await launch(t))();
  await requestState(client);
  const { data: { change } } = await client('/api/demo/propose', {});
  const { data, status } = await client('/api/preflight', { proposed: 'Keep five retries for the next production rollout.' });
  assert.equal(status, 200);
  assert.ok(data.open.some((entry) => entry.id === change.id));
  assert.ok(data.evidence.some((entry) => !entry.current && /two/.test(entry.quote)));
});
