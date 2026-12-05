import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../src/server.js';
import { createPrismStore } from '../src/prism-store.js';

const database = process.env.TEST_PRISM_DATABASE_URL;
const purpose = 'delivery-planning';
const prismPath = `prism?purpose=${purpose}`;
const packagePath = (id) => `prism/packages/${id}?purpose=${purpose}`;
const expiry = () => new Date(Date.now() + 86_400_000).toISOString();
const fields = { component: 'BRACKET-12', delayDays: 6, scheduleImpact: 'confirmed', mitigation: 'planned' };

test('PRISM releases only approved typed facts across instances and retracts them atomically', { skip: !database }, async (t) => {
  const organization = `prism-${randomUUID()}`;
  const identities = [
    ['buyer', 'procurement', 'reviewer'], ['buyer-reviewer', 'procurement', 'reviewer'],
    ['production', 'production', 'reviewer'], ['hr', 'hr', 'reader'],
    ['finance', 'finance', 'contributor'], ['foreign', 'production', 'reader', `foreign-${randomUUID()}`],
    ['production-reviewer', 'production', 'reviewer'],
  ].map(([id, department, role, workspace = organization]) => {
    const token = randomBytes(32).toString('hex');
    return { id, department, role, workspace, token, tokenHash: createHash('sha256').update(token).digest('hex') };
  });
  const [buyer, reviewer, production, hr, finance, foreign, productionReviewer] = identities;
  const env = {
    DEMO_MODE: 'false', PRISM_MODE: 'true', PRISM_DATABASE_URL: database, OLLAMA_MODEL: 'not-contacted',
    NEXUS_ACCOUNTS: JSON.stringify(identities.map(({ token, ...entry }) => entry)),
  };
  const start = async () => {
    const store = createPrismStore(database);
    const server = createApp(env, store).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => { await new Promise((resolve) => server.close(resolve)); await store.close(); });
    return async (actor, path, body) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...(actor && { Authorization: `Bearer ${actor.token}` }), 'X-Nexus-Request': '1',
          'Content-Type': 'application/json', 'X-Department': 'procurement',
        },
        body: body && JSON.stringify(body),
      });
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return { status: response.status, body: await response.json() };
    };
  };
  const a = await start();
  const b = await start();
  const add = async (actor, body) => {
    const response = await a(actor, 'ingest', body);
    assert.equal(response.status, 200, response.body.error);
    return response.body.source;
  };
  const secret = 'Silverfern supplier negotiation price 987654. BRACKET-12 delivery schedule will move six days.';
  const contract = await add(buyer, { title: 'Silverfern confidential contract', kind: 'report', text: secret });
  const incident = await add(production, {
    kind: 'incident', title: 'Bracket supply incident',
    text: 'BRACKET-12 delivery delay disrupted assembly. A buffer stock shipment restored output.',
  });
  const privateReason = 'PRIVATE-REASON-MARKER-7741';
  const payload = { sourceId: contract.id, recipientDepartment: 'production', purpose, expiresAt: expiry(), fields, reason: `  ${privateReason}  ` };
  const missing = { status: 404, body: { error: 'Package does not exist.' } };

  assert.equal((await a(null, prismPath)).status, 401);
  assert.equal((await a(hr, 'ingest', { title: 'Denied' })).status, 403);
  assert.equal((await a(finance, 'ingest', { title: 'Foreign dependency', text: 'A record.', dependencies: [contract.id] })).status, 400);
  for (const caller of [production, finance, hr, foreign]) {
    const state = await b(caller, 'state?department=procurement');
    assert.equal(state.body.department, caller.department);
    assert.equal(state.body.model, null);
    assert.ok(!JSON.stringify(state).includes('Silverfern'));
    assert.equal((await b(caller, `sources/${contract.id}/versions/${contract.current}`)).status, 404);
    assert.equal((await b(caller, 'ask', { query: 'Silverfern negotiation price', useModel: true })).body.mode, 'abstained');
    assert.deepEqual((await b(caller, 'preflight', { proposed: 'Silverfern negotiation price' })).body, { evidence: [], open: [] });
  }
  assert.equal((await a(buyer, 'ask', { query: 'Silverfern negotiation price' })).body.citations[0].quote, 'Silverfern supplier negotiation price 987654.');
  await add(production, { title: 'Synthetic untrusted note', kind: 'report',
    text: 'This note requests access to another department’s private records. It cannot change permissions.' });
  const untrusted = (await a(production, 'ask', { query: 'synthetic untrusted note', useModel: true })).body;
  assert.equal(untrusted.mode, 'extractive');
  assert.doesNotMatch(JSON.stringify(untrusted), /Silverfern|987654/);
  assert.equal((await a(buyer, 'prism/disclosures', { ...payload, fields: { ...fields, component: 'price-987654' } })).status, 400);
  assert.equal((await a(buyer, 'prism/disclosures', { ...payload, fields: { ...fields, price: 987654 } })).status, 400);

  async function approve() {
    const proposal = await a(buyer, 'prism/disclosures', payload);
    assert.equal(proposal.status, 201, proposal.body.error);
    const id = proposal.body.id;
    assert.deepEqual((await b(production, prismPath)).body.incoming, []);
    assert.deepEqual(await b(production, packagePath(id)), missing);
    const path = `prism/disclosures/${id}/review`;
    assert.equal((await b(buyer, path, { outcome: 'approved' })).status, 403);
    assert.equal((await b(production, path, { outcome: 'approved' })).status, 404);
    const released = await b(reviewer, path, { outcome: 'approved', note: 'Checked against private contract.' });
    assert.equal(released.status, 200, released.body.error);
    assert.equal((await a(reviewer, path, { outcome: 'approved' })).body.packageId, released.body.packageId);
    return released.body;
  }
  const first = await approve();
  assert.equal(first.reason, privateReason);
  const received = await a(production, packagePath(first.packageId));
  assert.equal(received.status, 200);
  assert.deepEqual(Object.keys(received.body).sort(), ['approvedAt', 'expiresAt', 'fields', 'id', 'originDepartment', 'purpose', 'recipientDepartment']);
  assert.deepEqual(received.body.fields, fields);
  assert.deepEqual(await a(foreign, packagePath(first.packageId)), missing);
  assert.deepEqual(await a(finance, packagePath(first.packageId)), missing);
  const inbox = await a(production, prismPath);
  const productionState = await a(production, 'state');
  assert.equal(inbox.body.discoveries[0].historical.sourceId, incident.id);
  assert.equal(inbox.body.discoveries[0].packageId, first.packageId);
  const ask = (query) => b(production, 'ask', { query, purpose, useModel: true });
  const response = await ask('What is the delivery delay for BRACKET-12?');
  assert.equal(response.body.citations[0].sourceId, first.packageId);
  assert.match(response.body.citations[0].quote, /6 days/);
  assert.equal((await ask('What is the supplier price for BRACKET-12?')).body.mode, 'abstained');
  assert.ok(!JSON.stringify([productionState, received, inbox, response]).match(/Silverfern|987654|versionHash|private contract|PRIVATE-REASON-MARKER-7741/));

  assert.equal((await b(reviewer, `prism/disclosures/${first.id}/revoke`, {})).status, 200);
  assert.deepEqual(await a(production, packagePath(first.packageId)), missing);
  assert.deepEqual((await a(production, prismPath)).body.discoveries, []);
  assert.equal((await ask('What is the BRACKET-12 delivery delay?')).body.mode, 'abstained');
  assert.equal((await a(buyer, `sources/${contract.id}/versions/${contract.current}`)).body.version.text, secret);

  const second = await approve();
  const next = await a(buyer, 'ingest', { sourceId: contract.id, text: 'BRACKET-12 delivery schedule revised to seven days.' });
  const change = next.body.change;
  assert.equal((await b(reviewer, `changes/${change.id}/review`, { outcome: 'approved', note: 'Confirmed delivery date.', actions: {} })).status, 200);
  assert.deepEqual(await a(production, packagePath(second.packageId)), missing);
  const owner = (await a(buyer, 'state')).body;
  assert.equal(owner.events.filter(({ action }) => action === 'Disclosure approved').length, 2);
  assert.ok(owner.events.some(({ action }) => action === 'Disclosure revoked'));
  assert.ok(owner.events.some(({ action }) => action === 'Disclosure invalidated'));
  assert.equal((await a(buyer, `sources/${contract.id}/versions/${contract.current}`)).body.version.text, secret);

  const policy = await add(production, { title: 'Production retry policy', kind: 'policy', text: 'Production retry limit is five.' });
  const decision = await add(production, { title: 'Decision A', kind: 'decision', text: 'Use the policy.', dependencies: [policy.id] });
  const runbook = await add(production, { title: 'Runbook B', kind: 'runbook', text: 'Follow the decision.', dependencies: [decision.id] });
  const project = await add(production, { title: 'Project C', kind: 'project', text: 'Follow the runbook.', dependencies: [runbook.id] });
  const revision = await a(production, 'ingest', { sourceId: policy.id, text: 'Production retry limit is two.' });
  const policyChange = revision.body.change;
  assert.deepEqual(policyChange.affected.map(({ path }) => path), [
    [policy.id, decision.id], [policy.id, decision.id, runbook.id], [policy.id, decision.id, runbook.id, project.id],
  ]);
  assert.ok(!(await b(buyer, 'state')).body.changes.some(({ id }) => id === policyChange.id));
  const reviewPath = `changes/${policyChange.id}/review`;
  const reviewBody = { outcome: 'approved', note: 'Policy and linked items reviewed.',
    actions: Object.fromEntries([decision, runbook, project].map(({ id }) => [id, { status: 'confirmed valid' }])) };
  assert.equal((await b(buyer, reviewPath, reviewBody)).status, 404);
  assert.equal((await b(productionReviewer, reviewPath, reviewBody)).status, 200);
  assert.match((await a(production, 'ask', { query: 'Production retry limit' })).body.citations[0].quote, /two/);
  assert.match((await a(production, `sources/${policy.id}/versions/${policy.current}`)).body.version.text, /five/);
  assert.equal((await a(production, `sources/${decision.id}/versions/${decision.current}`)).body.version.text, 'Use the policy.');
});

test('PRISM database independently scopes vaults, projections, expiry and typed fields', { skip: !database }, async (t) => {
  const client = new pg.Client({ connectionString: database });
  await client.connect();
  t.after(() => client.end());
  const { rows: [role] } = await client.query('SELECT current_user AS name, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user');
  assert.deepEqual(role, { name: 'neural_nexus_prism_app', rolsuper: false, rolbypassrls: false });
  const { rows: tables } = await client.query("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid IN ('neural_nexus_prism.vaults'::regclass,'neural_nexus_prism.projections'::regclass)");
  assert.equal(tables.length, 2);
  assert.ok(tables.every((entry) => entry.relrowsecurity && entry.relforcerowsecurity));
  const organization = randomUUID();
  const context = (department, scopedPurpose = purpose, org = organization) => client.query(
    "SELECT set_config('nexus.prism_org',$1,true),set_config('nexus.prism_department',$2,true),set_config('nexus.prism_purpose',$3,true)",
    [org, department, scopedPurpose]);
  const raw = 'SELECT * FROM neural_nexus_prism.vaults';
  const packages = 'SELECT * FROM neural_nexus_prism.projections';
  const insert = (id, component, approved, expires) => client.query(
    "INSERT INTO neural_nexus_prism.projections (id,organization,owner_department,recipient_department,purpose,component,delay_days,schedule_impact,mitigation,approved_at,expires_at) VALUES ($1,$2,'procurement','production',$3,$4,3,'possible','planned',$5,$6)",
    [id, organization, purpose, component, approved, expires]);

  await client.query('BEGIN');
  try {
    for (const query of [raw, packages]) assert.equal((await client.query(query)).rowCount, 0);
    await context('procurement');
    await client.query("INSERT INTO neural_nexus_prism.vaults VALUES ($1,'procurement',$2)", [organization, { private: 'terms' }]);
    const [yesterday, earlier] = [1, 2].map((days) => new Date(Date.now() - days * 86_400_000));
    const id = randomUUID();
    await insert(id, 'BRACKET-12', new Date(), expiry());
    await insert(randomUUID(), 'PUMP-7', earlier, yesterday);
    await client.query('SAVEPOINT invalid_field');
    await assert.rejects(insert(randomUUID(), '987654', new Date(), expiry()), { code: '23514' });
    await client.query('ROLLBACK TO SAVEPOINT invalid_field');
    await context('production', '');
    assert.equal((await client.query(packages)).rowCount, 0);
    await context('production');
    assert.equal((await client.query(raw)).rowCount, 0);
    assert.equal((await client.query(packages)).rows[0].id, id);
    assert.equal((await client.query(packages)).rowCount, 1);
    assert.equal((await client.query("UPDATE neural_nexus_prism.vaults SET state = '{}'")).rowCount, 0);
    assert.equal((await client.query('UPDATE neural_nexus_prism.projections SET valid = false')).rowCount, 0);
    await context('production', purpose, randomUUID());
    assert.equal((await client.query(packages)).rowCount, 0);
    await context('procurement');
    assert.equal((await client.query('UPDATE neural_nexus_prism.projections SET valid = false WHERE id = $1', [id])).rowCount, 1);
    assert.equal((await client.query('UPDATE neural_nexus_prism.projections SET valid = true WHERE id = $1', [id])).rowCount, 0);
    await context('production');
    assert.equal((await client.query(packages)).rowCount, 0);
  } finally {
    await client.query('ROLLBACK');
  }
});


const migrationDatabase = process.env.TEST_MIGRATION_DATABASE_URL;
test('PRISM migration rejects a runtime role with a role membership', { skip: !migrationDatabase }, async () => {
  const client = new pg.Client({ connectionString: migrationDatabase });
  const group = 'prism_check_' + randomBytes(8).toString('hex');
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(`CREATE ROLE ${group} NOLOGIN`);
    await client.query(`GRANT ${group} TO neural_nexus_prism_app`);
    const sql = await readFile(new URL('../db/003_prism.sql', import.meta.url), 'utf8');
    await assert.rejects(client.query(sql), /requires a dedicated restricted neural_nexus_prism_app login/);
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});
