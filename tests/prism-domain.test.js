// Contract tests for src/prism.js. Synthetic data only; no server or database.
import assert from 'node:assert/strict';
import test from 'node:test';
import { activeVersion, empty, ingest, review } from '../src/domain.js';
import { limits, proposeDisclosure, publicDisclosure, reconcileDisclosures, reviewDisclosure, revokeDisclosure } from '../src/prism.js';

const now = Date.parse('2026-03-01T00:00:00.000Z');
const day = 86_400_000;
const person = (id, role, extra) => ({ id, role, workspace: 'org-a', department: 'procurement', ...extra });
const author = person('buyer', 'contributor');
const approver = person('lead', 'reviewer');
const secret = 'Unit price is 4,200 under the confidential Northwind contract. Valve seals slip nine days.';

function vault() {
  const state = empty();
  const { source } = ingest(state, author, { title: 'Northwind supplier contract', kind: 'report', project: 'Sourcing', text: secret });
  return { state, source };
}
const request = (source, patch = {}, fields = {}) => ({
  sourceId: source.id, recipientDepartment: 'production', purpose: 'delivery-planning',
  expiresAt: new Date(now + 7 * day).toISOString(),
  fields: { component: 'VALVE-SEAL', delayDays: 9, scheduleImpact: 'possible', mitigation: 'planned', ...fields },
  ...patch,
});
function approved() {
  const { state, source } = vault();
  const record = proposeDisclosure(state, author, request(source), now);
  reviewDisclosure(state, approver, record.id, { outcome: 'approved' }, now + 1000);
  return { state, source, record };
}
const rejects = (state, status, work) => {
  const before = structuredClone(state);
  assert.throws(work, (error) => error.status === status);
  assert.deepEqual(state, before, 'a refused call must leave the vault untouched');
};

test('nothing is released before approval, and approval releases only the typed fields', () => {
  const { state, source } = vault();
  delete state.disclosures; // vault JSON written before PRISM
  const record = proposeDisclosure(state, author, request(source), now);
  assert.equal(record.status, 'pending');
  assert.equal(record.packageId, null);
  assert.equal(publicDisclosure(record, now), undefined);
  assert.deepEqual(reconcileDisclosures(state, author, now), []);

  reviewDisclosure(state, approver, record.id, { outcome: 'approved', note: 'Checked against Northwind terms' }, now + 1000);
  const shared = publicDisclosure(record, now + 2000);
  assert.deepEqual(shared, {
    id: record.packageId, originDepartment: 'procurement', recipientDepartment: 'production', purpose: 'delivery-planning',
    fields: { component: 'VALVE-SEAL', delayDays: 9, scheduleImpact: 'possible', mitigation: 'planned' },
    approvedAt: new Date(now + 1000).toISOString(), expiresAt: new Date(now + 7 * day).toISOString(),
  });
  assert.notEqual(shared.id, record.id);
  const released = JSON.stringify(shared);
  for (const hidden of [record.id, source.id, source.current, activeVersion(source).hash, source.title, 'Northwind', '4,200', 'buyer', 'lead', 'org-a']) {
    assert.ok(!released.includes(hidden), `leaked ${hidden}`);
  }
  shared.fields.delayDays = 0;
  assert.equal(record.fields.delayDays, 9, 'projection must not alias the record');
});

test('audit entries identify the action without confidential payload', () => {
  const { state, record } = approved();
  revokeDisclosure(state, approver, record.id, now + 2000);
  const events = state.events.filter((event) => event.disclosureId === record.id);
  assert.deepEqual(events.map((event) => event.action), ['Disclosure revoked', 'Disclosure approved', 'Disclosure proposed']);
  for (const event of events) assert.deepEqual(Object.keys(event).sort(), ['action', 'actor', 'at', 'disclosureId', 'id', 'sourceId']);
});

test('input is strict: no extra, missing or mistyped values', () => {
  const { state, source } = vault();
  const bad = [
    null, [], request(source, { note: 'extra' }), request(source, { status: 'approved' }), request(source, { fields: undefined }),
    request(source, {}, { price: 4200 }), request(source, {}, { delayDays: '9' }), request(source, {}, { delayDays: -1 }),
    request(source, {}, { delayDays: 1.5 }), request(source, {}, { delayDays: limits.delayDays + 1 }),
    request(source, {}, { scheduleImpact: 'severe' }), request(source, {}, { mitigation: 'Supplier agreed a discount' }),
    request(source, {}, { component: 'seal costs 4200' }), request(source, {}, { component: '' }),
    request(source, {}, { component: 'A'.repeat(limits.component + 1) }), request(source, {}, { component: ['VALVE'] }),
    request(source, {}, { component: activeVersion(source).hash.slice(0, 20) }), request(source, {}, { component: source.id.slice(-12) }),
    request(source, { recipientDepartment: 'procurement' }), request(source, { recipientDepartment: 'everyone' }),
    request(source, { purpose: 'marketing' }), request(source, { expiresAt: new Date(now).toISOString() }),
    request(source, { expiresAt: new Date(now + (limits.lifetimeDays + 1) * day).toISOString() }),
    request(source, { expiresAt: '2026-03-08T00:00' }), request(source, { expiresAt: '2026-02-30T00:00:00Z' }),
    request(source, { expiresAt: now + day }),
  ];
  for (const input of bad) rejects(state, 400, () => proposeDisclosure(state, author, input, now));
  rejects(state, 404, () => proposeDisclosure(state, author, request({ id: 'missing' }), now));
  for (const actor of [undefined, person('x', 'admin'), person('x', 'reviewer', { department: undefined }), person('x', 'reviewer', { workspace: '' })]) {
    rejects(state, 403, () => proposeDisclosure(state, actor, request(source), now));
  }
});

test('approval needs a different reviewer in the same organization and department', () => {
  const { state, source } = vault();
  const own = proposeDisclosure(state, approver, request(source), now);
  const decide = (actor, input = { outcome: 'approved' }) => () => reviewDisclosure(state, actor, own.id, input, now);
  rejects(state, 403, decide(approver));
  rejects(state, 403, decide(author));
  rejects(state, 404, decide(person('other', 'reviewer', { department: 'production' })));
  rejects(state, 404, decide(person('other', 'reviewer', { workspace: 'org-b' })));
  rejects(state, 400, decide(person('second', 'reviewer'), { outcome: 'approved', fields: {} }));
  rejects(state, 400, decide(person('second', 'reviewer'), { outcome: 'maybe' }));

  const second = person('second', 'reviewer');
  const first = reviewDisclosure(state, second, own.id, { outcome: 'approved' }, now);
  const packageId = first.packageId;
  const events = state.events.length;
  assert.equal(reviewDisclosure(state, second, own.id, { outcome: 'approved' }, now).packageId, packageId);
  assert.equal(state.events.length, events, 'a retried decision is not audited twice');
  rejects(state, 409, decide(second, { outcome: 'rejected' }));
  rejects(state, 409, decide(person('third', 'reviewer')));
});

test('rejected, withdrawn, revoked and expired disclosures release nothing and stay closed', () => {
  const { state, source } = vault();
  const rejected = proposeDisclosure(state, author, request(source), now);
  reviewDisclosure(state, approver, rejected.id, { outcome: 'rejected' }, now);
  assert.equal(publicDisclosure(rejected, now), undefined);
  rejects(state, 409, () => revokeDisclosure(state, approver, rejected.id, now));

  const withdrawn = proposeDisclosure(state, author, request(source), now);
  rejects(state, 403, () => revokeDisclosure(state, person('peer', 'contributor'), withdrawn.id, now));
  rejects(state, 404, () => revokeDisclosure(state, person('x', 'reviewer', { department: 'production' }), withdrawn.id, now));
  assert.equal(revokeDisclosure(state, author, withdrawn.id, now).status, 'revoked');
  rejects(state, 409, () => reviewDisclosure(state, approver, withdrawn.id, { outcome: 'approved' }, now));

  const live = proposeDisclosure(state, author, request(source), now);
  reviewDisclosure(state, approver, live.id, { outcome: 'approved' }, now);
  const expiry = Date.parse(live.expiresAt);
  assert.ok(publicDisclosure(live, expiry - 1));
  assert.equal(publicDisclosure(live, expiry), undefined);
  assert.equal(publicDisclosure(live, NaN), undefined);
  assert.deepEqual(reconcileDisclosures(state, author, expiry), []);
  revokeDisclosure(state, author, live.id, now);
  const events = state.events.length;
  revokeDisclosure(state, author, live.id, now);
  assert.equal(state.events.length, events);
  assert.equal(publicDisclosure(live, now), undefined);

  const late = proposeDisclosure(state, author, request(source), now);
  rejects(state, 409, () => reviewDisclosure(state, approver, late.id, { outcome: 'approved' }, expiry));
});

test('a Memory PR blocks approval, and an approved source change invalidates shares for good', () => {
  const { state, source, record: released } = approved();
  const waiting = proposeDisclosure(state, author, request(source), now);
  const { change } = ingest(state, author, { sourceId: source.id, text: 'Valve seals now slip twenty days.' });

  // A proposal alone leaves the approved version standing.
  assert.equal(reconcileDisclosures(state, author, now + 2000).length, 1);
  rejects(state, 409, () => reviewDisclosure(state, approver, waiting.id, { outcome: 'approved' }, now));

  review(state, approver, change.id, { outcome: 'approved', note: 'Supplier update' });
  rejects(state, 409, () => reviewDisclosure(state, approver, waiting.id, { outcome: 'approved' }, now));
  assert.deepEqual(reconcileDisclosures(state, approver, now + 3000), []);
  assert.equal(released.status, 'invalidated');
  assert.equal(waiting.status, 'invalidated');
  assert.equal(publicDisclosure(released, now), undefined);

  source.current = released.versionId; // pointing back does not revive a closed record
  assert.deepEqual(reconcileDisclosures(state, approver, now + 4000), []);
});

test('disputed, retired or removed sources cannot back a disclosure', () => {
  for (const status of ['disputed', 'superseded', 'no longer applicable', 'unknown']) {
    const { state, source } = approved();
    source.status = status;
    rejects(state, 409, () => proposeDisclosure(state, author, request(source), now));
    assert.deepEqual(reconcileDisclosures(state, approver, now + 2000), [], status);
  }
  const { state, record } = approved();
  state.sources = []; // what a demo reset does to old source IDs
  assert.deepEqual(reconcileDisclosures(state, approver, now + 2000), []);
  assert.equal(record.status, 'invalidated');
});

test('the projection fails closed on tampered records and drops unknown properties', () => {
  const { record } = approved();
  const noisy = { ...record, contractPrice: 4200, fields: { ...record.fields } };
  assert.ok(!JSON.stringify(publicDisclosure(noisy, now)).includes('4200'));
  for (const patch of [
    { fields: { ...record.fields, price: 4200 } }, { fields: { ...record.fields, mitigation: secret } }, { fields: null },
    { packageId: null }, { reviewedBy: record.proposedBy }, { reviewedAt: secret }, { purpose: 'anything' },
    { recipientDepartment: record.ownerDepartment }, { expiresAt: 'never' }, { status: 'pending' },
  ]) assert.equal(publicDisclosure({ ...record, ...patch }, now), undefined, JSON.stringify(patch));
  assert.equal(publicDisclosure(undefined, now), undefined);
});

test('capacity limits refuse new work but never block revocation', () => {
  const { state, source, record } = approved();
  state.events = Array.from({ length: limits.events }, () => ({}));
  rejects(state, 409, () => proposeDisclosure(state, author, request(source), now));
  assert.equal(revokeDisclosure(state, approver, record.id, now).status, 'revoked');

  state.events = [];
  state.disclosures = Array.from({ length: limits.records }, () => record);
  rejects(state, 409, () => proposeDisclosure(state, author, request(source), now));
});

test('optional proposal reason is validated, trimmed, private to owner vault and absent from projections and audit', () => {
  const { state, source } = vault();
  const reasonText = '  Internal context: need production buffer check  ';
  const withReason = proposeDisclosure(state, author, request(source, { reason: reasonText }), now);
  assert.equal(withReason.reason, 'Internal context: need production buffer check');
  const withoutReason = proposeDisclosure(state, author, request(source), now);
  assert.equal(withoutReason.reason, '');
  const emptyReason = proposeDisclosure(state, author, request(source, { reason: '   ' }), now);
  assert.equal(emptyReason.reason, '');

  reviewDisclosure(state, approver, withReason.id, { outcome: 'approved' }, now + 1000);
  const shared = publicDisclosure(withReason, now + 2000);
  assert.ok(shared);
  assert.equal(shared.reason, undefined);
  assert.ok(!JSON.stringify(shared).includes('Internal context'));
  assert.ok(!JSON.stringify(state.events).includes('Internal context'));

  for (const bad of [null, 123, ['reason'], 'x'.repeat(limits.reason + 1), 'has\0nul', 'bad\uD800surrogate']) {
    rejects(state, 400, () => proposeDisclosure(state, author, request(source, { reason: bad }), now));
  }
});
