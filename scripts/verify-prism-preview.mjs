import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const { PRISM_PREVIEW_APP: app, PRISM_PREVIEW_REVIEW: review } = process.env;
const [buyer, reviewer, planner, hr] = ['BUYER', 'REVIEWER', 'PLANNER', 'HR'].map((name) => process.env[`PRISM_${name}_TOKEN`]);
if (!app || !review || !buyer || !reviewer || !planner || !hr) throw new Error('Load the private preview acceptance environment.');
const host = (value) => new URL(value);
if (host(app).protocol !== 'https:' || host(review).protocol !== 'https:' || host(app).origin === host(review).origin) {
  throw new Error('Provide two distinct HTTPS preview Functions.');
}
const purpose = 'delivery-planning';
const inbox = `prism?purpose=${purpose}`;
const pathFor = (id) => `prism/packages/${id}?purpose=${purpose}`;
const secret = `Synthetic private supplier reference ${randomUUID()}. BRACKET-12 delivery delay is six days.`;

async function api(base, token, path, body, status = 200) {
  const response = await fetch(new URL(`/api/${path}`, base), {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json', 'X-Nexus-Request': '1',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  assert.equal(response.status, status, `${path}: expected HTTP ${status}`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}

for (const base of [app, review]) {
  const response = await fetch(new URL('/health', base), { signal: AbortSignal.timeout(15_000) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).storage, 'postgres-prism');
  await api(base, undefined, 'state', undefined, 401);
}
const { source } = await api(app, buyer, 'ingest', { title: 'Synthetic procurement evidence', kind: 'report', text: secret });
const draft = await api(app, buyer, 'prism/disclosures', {
  sourceId: source.id, recipientDepartment: 'production', purpose, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  fields: { component: 'BRACKET-12', delayDays: 6, scheduleImpact: 'confirmed', mitigation: 'planned' },
}, 201);
const reviewPath = `prism/disclosures/${draft.id}/review`;
assert.ok((await api(review, reviewer, inbox)).outgoing.some(({ id }) => id === draft.id));
assert.ok(!(await api(review, planner, inbox)).incoming.some(({ id }) => id === draft.id));
await api(review, buyer, reviewPath, { outcome: 'approved' }, 403);
const release = await api(review, reviewer, reviewPath, { outcome: 'approved' });
const packagePath = pathFor(release.packageId);
try {
  for (const base of [app, review]) {
    const received = await api(base, planner, packagePath);
    assert.deepEqual(received.fields, draft.fields);
    assert.deepEqual(Object.keys(received).sort(), ['approvedAt','expiresAt','fields','id','originDepartment','purpose','recipientDepartment']);
    await api(base, hr, packagePath, undefined, 404);
    await api(base, planner, `sources/${source.id}/versions/${source.current}`, undefined, 404);
  }
} finally {
  await api(review, reviewer, `prism/disclosures/${draft.id}/revoke`, {});
}
for (const base of [app, review]) await api(base, planner, packagePath, undefined, 404);
assert.equal((await api(app, buyer, `sources/${source.id}/versions/${source.current}`)).version.text, secret);
console.log('Two hosted Functions passed health, auth, cross-instance release, recipient isolation, cross-instance revocation and original preservation.');
