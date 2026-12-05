// Acceptance check for the two hosted PRISM preview Functions, signing in through
// the synthetic demo roles. It needs no credentials and writes synthetic records.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const { PRISM_PREVIEW_APP: app, PRISM_PREVIEW_REVIEW: review } = process.env;
if (!app || !review) throw new Error('Set PRISM_PREVIEW_APP and PRISM_PREVIEW_REVIEW.');
const host = (value) => new URL(value);
if (host(app).protocol !== 'https:' || host(review).protocol !== 'https:' || host(app).origin === host(review).origin) {
  throw new Error('Provide two distinct HTTPS preview Functions.');
}
const purpose = 'delivery-planning';
const inbox = `prism?purpose=${purpose}`;
const pathFor = (id) => `prism/packages/${id}?purpose=${purpose}`;
const secret = `Synthetic private supplier reference ${randomUUID()}. BRACKET-12 delivery delay is six days.`;

async function api(base, client, path, body, status = 200, method = body ? 'POST' : 'GET') {
  const response = await fetch(new URL(`/api/${path}`, base), {
    method,
    headers: {
      ...(client && { Cookie: client.cookie, 'X-Nexus-Session': client.session }),
      'Content-Type': 'application/json', 'X-Nexus-Request': '1',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  assert.equal(response.status, status, `${method} ${path.split('?')[0]}: expected HTTP ${status}, got ${response.status}`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return { data: await response.json(), cookie: response.headers.get('set-cookie') };
}

async function signIn(identity) {
  const { data, cookie } = await api(app, undefined, 'session', { identity }, 201);
  assert.match(cookie, /^__Host-nexus_prism=/);
  for (const flag of [/HttpOnly/i, /Secure/i, /SameSite=Strict/i]) assert.match(cookie, flag);
  return { cookie: cookie.split(';')[0], session: data.session };
}

for (const base of [app, review]) {
  const response = await fetch(new URL('/health', base), { signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).storage, 'postgres-prism');
  assert.equal((await api(base, undefined, 'state', undefined, 401)).data.login, 'roles');
  await api(base, undefined, 'session', { identity: 'admin' }, 400);
}
// A retired bearer token, or any other, is not a way in.
const bearer = await fetch(new URL('/api/state', app), { headers: { Authorization: `Bearer ${'0'.repeat(64)}` } });
assert.equal(bearer.status, 401);

const [buyer, reviewer, planner] = [await signIn('buyer'), await signIn('reviewer'), await signIn('planner')];
const identities = [];
for (const client of [buyer, reviewer, planner]) {
  const { data } = await api(review, client, 'state');
  identities.push([data.actor, data.department, data.role]);
}
assert.deepEqual(identities, [['buyer', 'procurement', 'contributor'], ['reviewer', 'procurement', 'reviewer'], ['planner', 'production', 'reader']]);

const { source } = (await api(app, buyer, 'ingest', { title: `Synthetic procurement evidence ${randomUUID().slice(0, 8)}`, kind: 'report', text: secret })).data;
const draft = (await api(app, buyer, 'prism/disclosures', {
  sourceId: source.id, recipientDepartment: 'production', purpose, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  fields: { component: 'BRACKET-12', delayDays: 6, scheduleImpact: 'confirmed', mitigation: 'planned' },
}, 201)).data;
const reviewPath = `prism/disclosures/${draft.id}/review`;
assert.ok((await api(review, reviewer, inbox)).data.outgoing.some(({ id }) => id === draft.id));
assert.ok(!JSON.stringify((await api(review, planner, inbox)).data).includes(draft.id));
await api(review, buyer, reviewPath, { outcome: 'approved' }, 403);
await api(review, planner, reviewPath, { outcome: 'approved' }, 403);
const release = (await api(review, reviewer, reviewPath, { outcome: 'approved' })).data;
const packagePath = pathFor(release.packageId);
try {
  for (const base of [app, review]) {
    const received = (await api(base, planner, packagePath)).data;
    assert.deepEqual(received.fields, draft.fields);
    assert.deepEqual(Object.keys(received).sort(), ['approvedAt','expiresAt','fields','id','originDepartment','purpose','recipientDepartment']);
    await api(base, planner, `sources/${source.id}/versions/${source.current}`, undefined, 404);
    assert.ok(!JSON.stringify((await api(base, planner, 'state')).data).includes(secret));
  }
} finally {
  await api(review, reviewer, `prism/disclosures/${draft.id}/revoke`, {});
}
for (const base of [app, review]) await api(base, planner, packagePath, undefined, 404);
assert.equal((await api(app, buyer, `sources/${source.id}/versions/${source.current}`)).data.version.text, secret);
for (const client of [buyer, reviewer, planner]) {
  await api(app, client, 'session', undefined, 200, 'DELETE');
  await api(review, client, 'state', undefined, 401);
}
console.log('Two hosted Functions passed health, role sign-in, identity records, release, isolation, cross-instance revocation and cross-instance sign-out.');
