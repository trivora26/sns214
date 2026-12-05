// Acceptance check for the Procurement-to-Production signature scenario.
//
// It talks HTTP only, signing in through the synthetic demo roles, and asserts
// on the actual status codes and response bodies of a running PRISM instance.
// The exported function is also used by tests/signature-scenario.test.js, which
// starts the app locally: set PRISM_SCENARIO_BASE_URL to do the same from a shell.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const purpose = 'delivery-planning';
const sessionPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const packagePattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const requestTimeout = 30_000;

async function request(base, client, path, { method = 'GET', body } = {}) {
  const response = await fetch(new URL(`/api/${path}`, base), {
    method,
    headers: {
      ...(client && { Cookie: client.cookie, 'X-Nexus-Session': client.session }),
      'Content-Type': 'application/json',
      'X-Nexus-Request': '1',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(requestTimeout),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = undefined;
  }
  return { response, data, text };
}

async function api(base, client, path, { method = 'GET', body, expect = 200, label = path } = {}) {
  const { response, data, text } = await request(base, client, path, { method, body });
  assert.equal(response.headers.get('cache-control'), 'no-store', `${label}: expected a non-cacheable response`);
  assert.ok(data !== undefined, `${label}: expected a JSON body, got ${JSON.stringify(text.slice(0, 200))}`);
  assert.equal(response.status, expect, `${label}: expected HTTP ${expect}, got ${response.status}${data.error ? ` (${data.error})` : ''}`);
  return { data, text };
}

async function signIn(base, identity) {
  const { response, data } = await request(base, undefined, 'session', { method: 'POST', body: { identity } });
  assert.equal(response.status, 201, `sign in as ${identity}: expected HTTP 201, got ${response.status}${data?.error ? ` (${data.error})` : ''}`);
  assert.ok(data !== undefined, `sign in as ${identity}: expected a JSON body`);
  const setCookie = response.headers.get('set-cookie');
  assert.ok(setCookie, `sign in as ${identity}: no session cookie was issued`);
  assert.equal(data.identity, identity);
  assert.equal(data.id, identity);
  assert.match(data.session, sessionPattern);
  // Never print or return this value in an assertion message.
  const cookie = setCookie.split(';')[0];
  assert.ok(cookie.includes('='), `sign in as ${identity}: the session cookie has no value`);
  return { cookie, session: data.session };
}

function assertNoPrivate(text, label, markers) {
  for (const marker of markers) {
    assert.ok(!text.includes(marker), `${label}: the response exposed private procurement text (${JSON.stringify(marker)})`);
  }
}

/**
 * Run the scenario against a running PRISM instance.
 * @param {string} base absolute base URL, for example http://127.0.0.1:3000
 */
export async function verifySignatureScenario(base) {
  const url = new URL(base);
  assert.ok(['http:', 'https:'].includes(url.protocol), 'The base URL must use HTTP or HTTPS.');

  const tag = randomUUID().slice(0, 8);
  const title = `Synthetic procurement signature ${tag}`;
  const component = 'BRACKET-12';
  const price = '987321';
  const negotiationNote = 'Supplier absorbs return freight and grants no further discount.';
  const previousCommitment = 'BRACKET-12 delivery commitment is six days from purchase order.';
  const nextCommitment = 'BRACKET-12 delivery commitment is seven days from purchase order.';
  const sourceText = `${previousCommitment} The agreed price is ${price} credits. Negotiation note: ${negotiationNote}`;
  const revisedText = `${nextCommitment} The agreed price is ${price} credits. Negotiation note: ${negotiationNote}`;
  const privateMarkers = [price, 'absorbs', 'return freight', 'further discount', negotiationNote];

  const buyer = await signIn(url.href, 'buyer');
  const reviewer = await signIn(url.href, 'reviewer');
  const planner = await signIn(url.href, 'planner');
  console.log('sign-in: buyer, reviewer and planner each hold a separate session');

  // 1. Buyer adds a synthetic procurement source and proposes a changed version.
  const added = await api(url.href, buyer, 'ingest', {
    method: 'POST', body: { title, kind: 'report', text: sourceText }, expect: 200, label: 'step 1 add the source',
  });
  const source = added.data.source;
  assert.ok(source, 'step 1: adding the source returned no source record');
  assert.equal(source.title, title);
  assert.equal(source.versions.length, 1);
  assert.equal(source.versions[0].text, sourceText);
  assert.equal(source.current, source.versions[0].id);
  const previousVersion = source.versions[0].id;

  const proposal = await api(url.href, buyer, 'ingest', {
    method: 'POST', body: { sourceId: source.id, text: revisedText }, expect: 200, label: 'step 1 propose the changed version',
  });
  const change = proposal.data.change;
  assert.ok(change, 'step 1: proposing a changed version returned no Memory PR');
  assert.equal(proposal.data.duplicate, undefined);
  assert.equal(change.sourceId, source.id);
  assert.equal(change.status, 'review required');
  assert.equal(change.by, 'buyer');
  assert.match(change.proposed, packagePattern);
  console.log(`step 1: buyer added "${title}" and proposed a changed version`);

  // 2. The Memory PR shows the previous and new passage; a different identity reviews it.
  const memory = await api(url.href, reviewer, 'state', { label: 'step 2 read the Memory PR' });
  const shown = memory.data.changes?.find((entry) => entry.id === change.id);
  assert.ok(shown, 'step 2: the reviewer cannot see the proposed Memory PR');
  assert.equal(shown.status, 'review required');
  const removed = shown.delta.removed.map((entry) => entry.quote);
  const addedQuotes = shown.delta.added.map((entry) => entry.quote);
  assert.ok(removed.includes(previousCommitment), `step 2: the Memory PR does not show the previous passage (got ${JSON.stringify(removed)})`);
  assert.ok(!removed.includes(nextCommitment), 'step 2: the previous passage list already contains the new commitment');
  assert.ok(addedQuotes.includes(nextCommitment), `step 2: the Memory PR does not show the new passage (got ${JSON.stringify(addedQuotes)})`);
  assert.ok(!addedQuotes.includes(previousCommitment), 'step 2: the new passage list still contains the old commitment');
  assert.equal(shown.by, 'buyer');

  const decided = await api(url.href, reviewer, `changes/${change.id}/review`, {
    method: 'POST',
    body: { outcome: 'approved', note: 'Synthetic reviewer confirmed the updated delivery commitment.', actions: {} },
    expect: 200,
    label: 'step 2 approve the Memory PR',
  });
  assert.equal(decided.data.status, 'approved');
  assert.equal(decided.data.reviewedBy, 'reviewer');
  console.log('step 2: the Memory PR showed the previous and new passage and a different identity approved it');

  // 3. Buyer proposes a four-field release; the proposer cannot approve it.
  const fields = { component, delayDays: 7, scheduleImpact: 'confirmed', mitigation: 'planned' };
  const expiresAt = new Date(Date.now() + 86_400_000).toISOString();
  const draft = await api(url.href, buyer, 'prism/disclosures', {
    method: 'POST',
    body: { sourceId: source.id, recipientDepartment: 'production', purpose, expiresAt, fields },
    expect: 201,
    label: 'step 3 propose the release',
  });
  assert.equal(draft.data.status, 'pending');
  assert.equal(draft.data.proposedBy, 'buyer');
  assert.equal(draft.data.ownerDepartment, 'procurement');
  assert.equal(draft.data.recipientDepartment, 'production');
  assert.equal(draft.data.packageId, null);
  assert.deepEqual(draft.data.fields, fields);
  assert.match(draft.data.id, packagePattern);
  const disclosureId = draft.data.id;

  const selfApproval = await api(url.href, buyer, `prism/disclosures/${disclosureId}/review`, {
    method: 'POST', body: { outcome: 'approved' }, expect: 403, label: 'step 3 proposer approval is refused',
  });
  assert.match(selfApproval.data.error, /reviewer must decide/i);

  const approved = await api(url.href, reviewer, `prism/disclosures/${disclosureId}/review`, {
    method: 'POST', body: { outcome: 'approved', note: 'Synthetic reviewer approved the four approved fields.' },
    expect: 200, label: 'step 3 reviewer approves the release',
  });
  assert.equal(approved.data.status, 'approved');
  assert.equal(approved.data.reviewedBy, 'reviewer');
  assert.notEqual(approved.data.proposedBy, approved.data.reviewedBy);
  assert.match(approved.data.packageId, packagePattern);
  const packageId = approved.data.packageId;
  console.log('step 3: buyer proposed a four-field release, could not approve it, and the reviewer approved it');

  // 4. Planner asks about the delay and receives only cited released facts.
  const delayQuery = 'What is the delivery delay for BRACKET-12?';
  const delay = await api(url.href, planner, 'ask', {
    method: 'POST', body: { query: delayQuery, purpose }, expect: 200, label: 'step 4 ask about the delay',
  });
  assert.equal(delay.data.mode, 'extractive');
  assert.ok(Array.isArray(delay.data.citations) && delay.data.citations.length > 0, 'step 4: no released evidence was cited');
  const cited = delay.data.citations.map((entry) => entry.quote).join('\n');
  assert.match(cited, /BRACKET-12/);
  assert.match(cited, /7 days/);
  assert.ok(delay.data.citations.every((entry) => entry.scope === 'released' && entry.purpose === purpose), 'step 4: a citation was not scoped to released delivery-planning facts');
  assert.ok(delay.data.citations.some((entry) => entry.sourceId === packageId), 'step 4: no citation points at the approved package');
  assertNoPrivate(delay.text, 'step 4', privateMarkers);
  console.log('step 4: planner received cited released facts with neither the price nor the negotiation note');

  // 5. Private questions and the private source stay closed to the planner.
  const privateAnswer = await api(url.href, planner, 'ask', {
    method: 'POST',
    body: { query: 'What is the agreed price and the negotiation note for BRACKET-12?', purpose },
    expect: 200,
    label: 'step 5 ask for the price and note',
  });
  assert.equal(privateAnswer.data.mode, 'abstained');
  assert.deepEqual(privateAnswer.data.citations, []);
  assertNoPrivate(privateAnswer.text, 'step 5 ask', privateMarkers);

  for (const versionId of [previousVersion, change.proposed]) {
    const denied = await api(url.href, planner, `sources/${source.id}/versions/${versionId}`, {
      expect: 404, label: 'step 5 planner opens a procured source version',
    });
    assert.match(denied.data.error, /Source version does not exist/i);
  }
  const ownerRead = await api(url.href, buyer, `sources/${source.id}/versions/${change.proposed}`, {
    expect: 200, label: 'step 5 buyer reads the current version',
  });
  assert.equal(ownerRead.data.version.text, revisedText);
  console.log('step 5: planner got nothing private and could not open the source or its versions');
  // The same question without the released scope searches only the planner's own vault.
  // Indirect wordings avoid the words the released scope treats as private.
  const probes = [
    { label: 'own vault price question', body: { query: 'What is the agreed price and the negotiation note for BRACKET-12?' } },
    { label: 'own vault with history', body: { query: 'Show the BRACKET-12 supplier price history.', history: true } },
    { label: 'released indirect figure', body: { query: `Is the BRACKET-12 delivery delay tied to a figure of ${price}?`, purpose } },
    { label: 'released indirect freight', body: { query: 'Does the BRACKET-12 delivery schedule mention return freight being absorbed?', purpose } },
    { label: 'released follow-up', body: { query: 'And what did we agree for that delivery?', followup: 'What is the BRACKET-12 agreed price?', purpose } },
  ];
  const probe = async (stage) => {
    for (const { label, body } of probes) {
      const reply = await api(url.href, planner, 'ask', { method: 'POST', body, expect: 200, label: `step 7 ${stage}: ${label}` });
      // The figure and wording may be in the question; neither may come back.
      assertNoPrivate(reply.text, `step 7 ${stage}: ${label}`, privateMarkers);
      if (!body.purpose) assert.deepEqual(reply.data.citations, [], `step 7 ${stage}: ${label} returned citations`);
    }
  };
  await probe('while released');

  // 6. Revocation removes the package everywhere the planner can look.
  const revoked = await api(url.href, reviewer, `prism/disclosures/${disclosureId}/revoke`, {
    method: 'POST', body: {}, expect: 200, label: 'step 6 revoke the release',
  });
  assert.equal(revoked.data.status, 'revoked');
  assert.equal(revoked.data.closedBy, 'reviewer');

  const afterAsk = await api(url.href, planner, 'ask', {
    method: 'POST', body: { query: delayQuery, purpose }, expect: 200, label: 'step 6 ask again after revocation',
  });
  assert.equal(afterAsk.data.mode, 'abstained');
  assert.deepEqual(afterAsk.data.citations, []);

  const inbox = await api(url.href, planner, `prism?purpose=${purpose}`, { expect: 200, label: 'step 6 read the package inbox after revocation' });
  assert.deepEqual(inbox.data.incoming, []);
  assert.deepEqual(inbox.data.discoveries, []);
  assertNoPrivate(inbox.text, 'step 6 /api/prism', privateMarkers);

  const missing = await api(url.href, planner, `prism/packages/${packageId}?purpose=${purpose}`, {
    expect: 404, label: 'step 6 open the package by ID after revocation',
  });
  assert.match(missing.data.error, /Package does not exist/i);
  console.log('step 6: after revocation the planner gets no package from ask, /api/prism or the package ID');
  await probe('after revocation');
  console.log('step 7: direct and indirect private questions returned nothing private, before and after revocation');

  return { title, sourceId: source.id, packageId, disclosureId };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.env.PRISM_SCENARIO_BASE_URL;
  try {
    if (!base) throw new Error('Set PRISM_SCENARIO_BASE_URL to the base URL of a running PRISM instance.');
    await verifySignatureScenario(base);
    console.log('Signature scenario passed.');
  } catch (error) {
    console.error(`Signature scenario failed: ${error.message}`);
    process.exitCode = 1;
  }
}
