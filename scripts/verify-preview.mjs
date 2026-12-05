import assert from 'node:assert/strict';
import { readFile, unlink, writeFile } from 'node:fs/promises';

const dashboard = new URL(process.env.DEMO_BASE_URL || '');
const knowledge = new URL(process.env.KNOWLEDGE_CI_BASE_URL || '');
assert.notEqual(dashboard.host, knowledge.host, 'Use the two distinct preview Function endpoints.');

const request = async (base, path, { payload, cookie } = {}) => {
  const headers = { 'X-Nexus-Request': '1' };
  if (cookie) headers.Cookie = cookie;
  if (payload) headers['Content-Type'] = 'application/json';
  const result = await fetch(new URL(path, base), {
    headers, method: payload ? 'POST' : 'GET', body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(25_000),
  });
  const data = await result.json();
  return { status: result.status, data, cookie: result.headers.get('set-cookie') };
};
const send = (base, path, options) => request(base, path, options).then((result) => {
  assert.equal(result.status, 200, `${base.host} ${path}: ${result.data.error ?? result.status}`);
  return result;
});
const auth = (result) => result.cookie.split(';', 1)[0];

const receipt = process.env.PREVIEW_RESTART_RECEIPT;
if (process.argv.includes('--check-restart')) {
  assert.ok(receipt, 'Set PREVIEW_RESTART_RECEIPT to the private smoke-test receipt.');
  const { cookie, changeId } = JSON.parse(await readFile(receipt, 'utf8'));
  for (const base of [dashboard, knowledge]) {
    const state = (await send(base, '/api/state', { cookie })).data;
    assert.ok(state.changes.some((change) => change.id === changeId && change.status === 'approved'));
  }
  await unlink(receipt);
  console.log('The previously approved workspace survived the Function redeployment.');
  process.exit(0);
}

const impactPreview = await send(knowledge, '/');
assert.equal(impactPreview.cookie, null, 'The standalone fixture endpoint never sets a session.');
assert.equal(impactPreview.data.affected.length, 3);

const [aHealth, bHealth] = await Promise.all([send(dashboard, '/health'), send(knowledge, '/health')]);
assert.equal(aHealth.data.storage, 'postgres');
assert.equal(bHealth.data.storage, 'postgres');

const initialA = await send(dashboard, '/api/state');
assert.match(initialA.cookie, /HttpOnly/i);
assert.match(initialA.cookie, /Secure/i);
assert.match(initialA.cookie, /SameSite=Strict/i);
assert.doesNotMatch(initialA.cookie, /;\s*Domain=/i);
const cookie = auth(initialA);
const question = { query: 'What is the current production retry limit?' };
const original = initialA.data.sources.find((source) => source.title === 'Production retry policy');
const initialB = await send(knowledge, '/api/state', { cookie });
assert.equal(initialB.data.sources.find((source) => source.title === original.title).current, original.current);

const { data: { change } } = await send(dashboard, '/api/demo/propose', { cookie, payload: {} });
assert.equal(change.affected.length, 3);
const inB = (await send(knowledge, '/api/state', { cookie })).data;
assert.equal(inB.changes[0].id, change.id);
const actions = Object.fromEntries(change.affected.map(({ sourceId, base }) => {
  const before = inB.sources.find((source) => source.id === sourceId).versions.find((entry) => entry.id === base);
  return [sourceId, { status: 'updated', text: before.text.replaceAll('five', 'two') }];
}));
const result = await send(knowledge, `/api/changes/${change.id}/review`, {
  cookie, payload: { outcome: 'approved', note: 'Verified updated retry guidance across Function handlers.', actions },
});
assert.equal(result.data.status, 'approved');
for (const base of [dashboard, knowledge]) {
  const after = (await send(base, '/api/state', { cookie })).data;
  assert.equal(after.changes[0].id, change.id);
  assert.equal(after.changes[0].status, 'approved');
  assert.equal(after.events.filter((event) => event.action === 'Memory PR approved').length, 1);
  assert.match((await send(base, '/api/ask', { cookie, payload: question })).data.citations[0].quote, /two/);
  assert.match((await send(base, `/api/sources/${original.id}/versions/${original.current}`, { cookie })).data.version.text, /five/);
}

const other = await send(knowledge, '/api/state');
const otherCookie = auth(other);
assert.notEqual(otherCookie, cookie);
assert.deepEqual(other.data.changes, []);
assert.match((await send(dashboard, '/api/ask', { cookie: otherCookie, payload: question })).data.citations[0].quote, /five/);
const forbidden = await request(knowledge, `/api/sources/${original.id}/versions/${original.current}`, { cookie: otherCookie });
assert.equal(forbidden.status, 404);

const askFirst = await send(knowledge, '/api/ask', { payload: question });
const askState = await send(dashboard, '/api/state', { cookie: auth(askFirst) });
assert.ok(askState.data.sources.some((source) => source.current === askFirst.data.citations[0].versionId));
if (receipt) await writeFile(receipt, JSON.stringify({ cookie, changeId: change.id }), { mode: 0o600, flag: 'wx' });
console.log('Two distinct PostgreSQL-backed Function handlers shared the signed workspace. Cross-handler approval, evidence history, initial reads, and visitor isolation passed.');
