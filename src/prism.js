// ECHO PRISM selective disclosure: domain rules only.
//
// A department releases four typed fields about one of its sources to one other
// department, for one purpose, until an expiry, after a second person approves.
//
// Caller contract. This module cannot verify these:
// - `state` is the private vault of exactly actor.workspace + actor.department.
// - `actor` { id, role, workspace, department } is derived by the server from the
//   authenticated account, never from the request.
// - Every mutating call runs under the vault's write lock.
// - Recipients receive only publicDisclosure() output, never a vault or a record.
// - After ANY change to a vault (a disclosure call, ingest, Memory PR review,
//   reset), call reconcileDisclosures() in the same transaction and replace that
//   department's recipient-visible projection with its result.
// - Recipient reads filter by workspace, recipientDepartment and expiresAt. The
//   server owns the workspace scope: a projection does not carry it.
//
// Like domain.js, functions do no I/O and mutate `state` in place. A call that
// throws a Problem leaves `state` untouched. `now` is epoch milliseconds.
//
// Private record (owner vault only), in state.disclosures, newest first:
//   { id, packageId, workspace, ownerDepartment, sourceId, versionId, versionHash,
//     recipientDepartment, purpose, fields, reason, expiresAt, status, proposedBy,
//     proposedAt, reviewedBy, reviewedAt, note, closedBy, closedAt }
//   status: pending -> approved | rejected | revoked | invalidated
//           approved -> revoked | invalidated
//   packageId is null until approval. Closed records never reopen.
//
// Public projection (recipient-visible), the complete shape:
//   { id: packageId, originDepartment, recipientDepartment, purpose,
//     fields: { component, delayDays, scheduleImpact, mitigation },
//     approvedAt, expiresAt }

import { randomUUID } from 'node:crypto';
import { activeVersion, getSource, Problem } from './domain.js';

export const departments = Object.freeze(['hr', 'finance', 'business', 'engineering', 'production', 'procurement', 'logistics']);
export const purposes = Object.freeze(['delivery-planning']);
export const scheduleImpacts = Object.freeze(['none', 'possible', 'confirmed']);
export const mitigations = Object.freeze(['none', 'planned', 'in-progress', 'complete']);
export const limits = Object.freeze({ delayDays: 365, component: 32, lifetimeDays: 90, reason: 280, note: 1000, records: 200, events: 5000 });

const roles = ['contributor', 'reviewer'];
// Allow-list: a source in any other revalidation status cannot back a disclosure.
const usableStatuses = ['active', 'confirmed valid', 'updated'];
const open = (record) => record.status === 'pending' || record.status === 'approved';

const requireValue = (condition, status, message) => {
  if (!condition) throw new Problem(status, message);
};
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const exactKeys = (value, required, optional = []) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && required.every((key) => Object.hasOwn(value, key))
  && Object.keys(value).every((key) => required.includes(key) || optional.includes(key));

// A short code or slug: no spaces or punctuation that would carry prose, and no
// long hexadecimal run that would carry a record ID or content hash.
const isComponent = (value) => typeof value === 'string' && value.length <= limits.component
  && /^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/.test(value) && !/[0-9a-f]{12}/i.test(value);

// Copies the four approved fields one by one; returns undefined if any is invalid.
function safeFields(fields) {
  if (!exactKeys(fields, ['component', 'delayDays', 'scheduleImpact', 'mitigation'])) return undefined;
  const { component, delayDays, scheduleImpact, mitigation } = fields;
  const valid = isComponent(component) && Number.isInteger(delayDays) && delayDays >= 0 && delayDays <= limits.delayDays
    && scheduleImpacts.includes(scheduleImpact) && mitigations.includes(mitigation);
  return valid ? { component, delayDays: delayDays + 0, scheduleImpact, mitigation } : undefined;
}

// ISO 8601 with an explicit zone. Rejects dates that Date.parse would roll over.
function instant(value) {
  const match = typeof value === 'string'
    && value.match(/^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/);
  if (!match) return NaN;
  const [, year, month, day] = match.map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day ? Date.parse(value) : NaN;
}

function checkActor(actor) {
  requireValue(text(actor?.id) && roles.includes(actor.role) && text(actor.workspace) && departments.includes(actor.department),
    403, 'A departmental identity is required.');
}

// Another scope's record is indistinguishable from a missing one.
function ownRecord(state, actor, id) {
  const record = state.disclosures?.find((entry) => entry.id === id);
  requireValue(record && record.workspace === actor.workspace && record.ownerDepartment === actor.department,
    404, 'Disclosure does not exist.');
  return record;
}

// True only while the exact approved version the record was drafted from still stands.
function unchanged(state, record) {
  const source = getSource(state, record.sourceId);
  const version = source && activeVersion(source);
  return Boolean(version) && usableStatuses.includes(source.status)
    && version.id === record.versionId && version.hash === record.versionHash;
}

const underReview = (state, sourceId) => (state.changes ?? []).some((change) => change.status === 'review required'
  && (change.sourceId === sourceId || change.affected?.some((hit) => hit.sourceId === sourceId)));

// Audit entries stay in the owner vault and never carry field values or notes.
const hasAuditRoom = (state) => requireValue((state.events?.length ?? 0) < limits.events, 409, 'This workspace reached its audit capacity.');
function audit(state, actor, action, record, now) {
  (state.events ??= []).unshift({ id: randomUUID(), at: new Date(now).toISOString(), actor: actor.id, action,
    disclosureId: record.id, sourceId: record.sourceId });
}

// input: { sourceId, recipientDepartment, purpose, expiresAt, fields, reason? }.
// Either role may propose. Returns the new pending record.
export function proposeDisclosure(state, actor, input, now = Date.now()) {
  checkActor(actor);
  requireValue(exactKeys(input, ['sourceId', 'recipientDepartment', 'purpose', 'expiresAt', 'fields'], ['reason']),
    400, 'Provide only the source, recipient, purpose, expiry, fields and optional reason.');
  const { sourceId, recipientDepartment, purpose, reason = '' } = input;
  requireValue(typeof reason === 'string' && reason.length <= limits.reason && reason.isWellFormed() && !reason.includes('\0'),
    400, `Enter a reason for sharing of up to ${limits.reason} characters.`);
  requireValue(departments.includes(recipientDepartment) && recipientDepartment !== actor.department,
    400, 'Select another department as the recipient.');
  requireValue(purposes.includes(purpose), 400, 'Select a supported purpose.');
  const expires = instant(input.expiresAt);
  requireValue(expires > now && expires <= now + limits.lifetimeDays * 86_400_000,
    400, `Set a future expiry within ${limits.lifetimeDays} days, with a time zone.`);
  const fields = safeFields(input.fields);
  requireValue(fields, 400, 'Enter a component code, whole delay days, a schedule impact and a mitigation status.');
  const source = getSource(state, sourceId);
  requireValue(source, 404, 'Source does not exist.');
  const version = activeVersion(source);
  requireValue(version && usableStatuses.includes(source.status), 409, 'This source is not current approved knowledge.');
  requireValue((state.disclosures?.length ?? 0) < limits.records, 409, 'This vault reached its disclosure limit.');
  hasAuditRoom(state);

  const record = {
    id: randomUUID(), packageId: null, workspace: actor.workspace, ownerDepartment: actor.department,
    sourceId: source.id, versionId: version.id, versionHash: version.hash,
    recipientDepartment, purpose, fields, reason: reason.trim(), expiresAt: new Date(expires).toISOString(), status: 'pending',
    proposedBy: actor.id, proposedAt: new Date(now).toISOString(),
    reviewedBy: null, reviewedAt: null, note: '', closedBy: null, closedAt: null,
  };
  (state.disclosures ??= []).unshift(record);
  audit(state, actor, 'Disclosure proposed', record, now);
  return record;
}

// input: { outcome: 'approved' | 'rejected', note? }. Reviewers of the owning
// department only; a proposer cannot approve their own proposal. Repeating the
// same decision as the same reviewer returns the record unchanged.
export function reviewDisclosure(state, actor, id, input, now = Date.now()) {
  checkActor(actor);
  requireValue(actor.role === 'reviewer', 403, 'A human reviewer must decide this disclosure.');
  const record = ownRecord(state, actor, id);
  requireValue(exactKeys(input, ['outcome'], ['note']) && ['approved', 'rejected'].includes(input.outcome),
    400, 'Select approve or reject.');
  const { outcome, note = '' } = input;
  requireValue(typeof note === 'string' && note.length <= limits.note && note.isWellFormed() && !note.includes('\0'),
    400, `Enter a review note of up to ${limits.note} characters.`);
  if (record.status === outcome && record.reviewedBy === actor.id) return record;
  requireValue(record.status === 'pending', 409, 'This disclosure is already closed.');
  if (outcome === 'approved') {
    requireValue(record.proposedBy !== actor.id, 403, 'You proposed this disclosure. A different reviewer must approve it.');
    requireValue(Date.parse(record.expiresAt) > now, 409, 'This disclosure expired before review. Propose it again.');
    requireValue(unchanged(state, record), 409, 'The source changed since this was proposed. Reject it and propose again.');
    requireValue(!underReview(state, record.sourceId), 409, 'The source is under review. Resolve its Memory PR first.');
  }
  hasAuditRoom(state);

  record.status = outcome;
  record.reviewedBy = actor.id;
  record.reviewedAt = new Date(Math.max(now, Date.parse(record.proposedAt))).toISOString();
  record.note = note.trim();
  if (outcome === 'approved') record.packageId = randomUUID();
  audit(state, actor, `Disclosure ${outcome}`, record, now);
  return record;
}

// Withdraws a pending proposal or revokes an approved one. Allowed to its
// proposer and to any reviewer of the owning department. Idempotent. The audit
// capacity never blocks it, because that would leave a release in place.
export function revokeDisclosure(state, actor, id, now = Date.now()) {
  checkActor(actor);
  const record = ownRecord(state, actor, id);
  requireValue(actor.role === 'reviewer' || record.proposedBy === actor.id, 403, 'Only its proposer or a reviewer can revoke this.');
  if (record.status === 'revoked') return record;
  requireValue(open(record), 409, 'This disclosure is already closed.');
  const action = record.status === 'pending' ? 'Disclosure withdrawn' : 'Disclosure revoked';
  record.status = 'revoked';
  record.closedBy = actor.id;
  record.closedAt = new Date(now).toISOString();
  audit(state, actor, action, record, now);
  return record;
}

// The only recipient-safe view of a record, or undefined unless it is approved
// and unexpired. Every value is rebuilt and revalidated, so unexpected properties
// on a stored record cannot pass through. It cannot see source changes: use
// reconcileDisclosures() on the owner vault for that.
export function publicDisclosure(record, now = Date.now()) {
  if (record?.status !== 'approved' || !(instant(record.expiresAt) > now)) return undefined;
  const { packageId, ownerDepartment, recipientDepartment, purpose, reviewedBy, proposedBy, reviewedAt, expiresAt } = record;
  const fields = safeFields(record.fields);
  const valid = fields && text(packageId) && departments.includes(ownerDepartment) && departments.includes(recipientDepartment)
    && ownerDepartment !== recipientDepartment && purposes.includes(purpose) && text(reviewedBy) && reviewedBy !== proposedBy
    && !Number.isNaN(instant(reviewedAt));
  if (!valid) return undefined;
  return { id: packageId, originDepartment: ownerDepartment, recipientDepartment, purpose, fields, approvedAt: reviewedAt, expiresAt };
}

// Permanently invalidates open records whose source moved, was disputed or
// retired, or disappeared, then returns every projection this vault currently
// releases. `actor` is whoever caused the change and is used only for the audit.
export function reconcileDisclosures(state, actor, now = Date.now()) {
  checkActor(actor);
  for (const record of state.disclosures ?? []) {
    if (!open(record) || unchanged(state, record)) continue;
    record.status = 'invalidated';
    record.closedBy = actor.id;
    record.closedAt = new Date(now).toISOString();
    audit(state, actor, 'Disclosure invalidated', record, now);
  }
  return (state.disclosures ?? []).map((record) => publicDisclosure(record, now)).filter(Boolean);
}
