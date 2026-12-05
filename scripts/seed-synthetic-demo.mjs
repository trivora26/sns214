// Seeds an EMPTY synthetic demo workspace through the public API, as the demo
// identities would. Every record is fabricated and labelled "[Synthetic]".
// It refuses to run against a workspace that already holds records.
//
// Usage: SEED_BASE_URL=https://host node scripts/seed-synthetic-demo.mjs
import assert from 'node:assert/strict';

const base = process.env.SEED_BASE_URL;
if (!base) throw new Error('Set SEED_BASE_URL to the demo application URL.');

const label = (title) => `[Synthetic] ${title}`;
const note = 'Fabricated demonstration record. ';

async function api(client, path, body, status = 200, method = body ? 'POST' : 'GET') {
  const response = await fetch(new URL(`/api/${path}`, base), {
    method,
    headers: {
      ...(client && { Cookie: client.cookie, 'X-Nexus-Session': client.session }),
      'Content-Type': 'application/json', 'X-Nexus-Request': '1',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data = await response.json();
  assert.equal(response.status, status, `${method} ${path}: HTTP ${response.status} ${data.error ?? ''}`);
  return { data, response };
}

async function signIn(identity) {
  const { data, response } = await api(undefined, 'session', { identity }, 201);
  return { cookie: response.headers.get('set-cookie').split(';')[0], session: data.session };
}

const buyer = await signIn('buyer');
const reviewer = await signIn('reviewer');
const before = (await api(buyer, 'state')).data;
assert.equal(before.sources.length, 0, 'This workspace is not empty. Nothing was written.');

const add = async (title, kind, project, text, dependencies = []) => (await api(buyer, 'ingest', {
  title: label(title), kind, project, text: note + text, dependencies, origin: 'Synthetic demonstration seed',
})).data.source.id;

const commitmentText = 'BRACKET-12 delivery lead time is six weeks from purchase order. The supplier reserves one shipment slot each week.';
const commitment = await add('BRACKET-12 supplier delivery commitment', 'policy', 'Line 4 retrofit', commitmentText);
const decision = await add('Decision: plan the retrofit on a six week lead time', 'decision', 'Line 4 retrofit',
  'Decision: schedule the retrofit around a six week BRACKET-12 lead time. Rationale: it matches the recorded supplier commitment. Alternative considered: hold safety stock. Constraint: the line can pause only once.', [commitment]);
const runbook = await add('Receiving runbook for BRACKET-12', 'runbook', 'Line 4 retrofit',
  'Book the receiving bay five weeks after the purchase order and confirm the BRACKET-12 shipment slot with the supplier.', [commitment]);
await add('Line 4 retrofit schedule', 'project', 'Line 4 retrofit',
  'Installation starts in week seven. It follows the retrofit decision and the receiving runbook.', [decision, runbook]);
await add('Meeting transcript: supplier delivery review', 'meeting', 'Line 4 retrofit',
  'Buyer: we are planning on the six week lead time. Engineer: the receiving bay is booked for week five. Action: confirm the slot.', [commitment]);
await add('Private negotiation memo', 'report', 'Commercial',
  'Negotiated BRACKET-12 price is 48 credits per unit. Negotiation note: a volume rebate was discussed and is not for release.');
await add('Past incident: pump shipment delay', 'incident', 'Line 2 upgrade',
  'A supplier lead time slipped and the pump shipment delay stalled line commissioning. Resolution: split the purchase order and book a second carrier.');
await add('Current issue: bracket shipment slipping', 'issue', 'Line 4 retrofit',
  'The supplier lead time slipped and a shipment delay may stall line commissioning.');
const status = await add('Delivery status update for BRACKET-12', 'report', 'Line 4 retrofit',
  'BRACKET-12 delivery delay is two weeks. Schedule impact is possible and a mitigation is planned.');

const proposal = (await api(buyer, 'prism/disclosures', {
  sourceId: status, recipientDepartment: 'production', purpose: 'delivery-planning',
  expiresAt: new Date(Date.now() + 6 * 86_400_000).toISOString(),
  fields: { component: 'BRACKET-12', delayDays: 14, scheduleImpact: 'possible', mitigation: 'planned' },
  reason: 'Synthetic example: Production plans around the delivery date.',
}, 201)).data;
await api(reviewer, `prism/disclosures/${proposal.id}/review`, { outcome: 'approved', note: 'Synthetic approval for the demonstration.' });

// One open change, so the dependency diagram is visible on arrival.
const { change } = (await api(buyer, 'ingest', {
  sourceId: commitment, text: note + commitmentText.replace('six weeks', 'eight weeks'), origin: 'Synthetic demonstration seed',
})).data;

const after = (await api(buyer, 'state')).data;
for (const client of [buyer, reviewer]) await api(client, 'session', undefined, 200, 'DELETE');
console.log(`Seeded ${after.sources.length} synthetic records, 1 approved release, 1 open change reaching ${change.affected.length} records, ${after.discoveries.length} Radar match(es).`);
