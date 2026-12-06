import express from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { Problem } from '../domain.js';
import { parseBrief, required, selectedEvidence, sourcesFrom } from './evidence.js';
import { append, children, createCase, getCase, lineage, listCases, records, touch, unapproved, vaultState } from './store.js';
import { advance, closeCase, currentConditions, detail, inheritedRisks, maxRetries, payloads, proposersOf, publicCase,
  retryCase, retryCount, writeInspections, writeMemory } from './workflow.js';
import { accepted, critical, kindKey } from './verdict.js';
import { sameProposal } from './guard.js';

export const maxReopenings = 3;
const writer = (actor) => ['contributor', 'reviewer'].includes(actor.role);

function canWrite(actor) {
  if (!writer(actor)) throw new Problem(403, 'This account has read-only access.');
}
// A reviewer who wrote no brief in this case's line.
const independent = (actor, row, entries) => actor.role === 'reviewer' && !proposersOf(row, entries).includes(actor.id);

function requireIndependent(actor, row, entries) {
  if (!independent(actor, row, entries)) throw new Problem(403, 'This needs a reviewer who did not propose the case.');
}

// Why this identity cannot reopen the case, or nothing when it can.
function reopenRefusal(actor, row, entries, { depth, reopened }) {
  const [verdict] = payloads(entries, 'verdict');
  if (!['REJECTED', 'DEFERRED'].includes(verdict?.decision)) return [409, 'Only rejected or deferred cases can be reopened.'];
  if (!writer(actor)) return [403, 'This account has read-only access.'];
  if (reopened) return [409, 'This case was already reopened. Continue from the later case.'];
  if (depth > maxReopenings) return [409, `This proposal was already reopened ${maxReopenings} times.`];
  const grave = verdict.risks.some(critical) || verdict.gate === 'security_review_insufficient';
  if (grave && !independent(actor, row, entries)) {
    return [403, 'A reviewer who did not propose it must reopen a case with a critical risk or an insufficient security review.'];
  }
  return undefined;
}

async function permissions(client, actor, row, entries) {
  const [verdict] = payloads(entries, 'verdict');
  const later = await children(client, row.id);
  const depth = (await lineage(client, row)).length;
  const reviewer = independent(actor, row, entries);
  const inspections = entries.filter(({ kind }) => kind === 'inspection');
  const latest = inspections.filter(({ round }) => round === Math.max(...inspections.map((entry) => entry.round)));
  const stops = latest.filter(({ payload }) => payload.decision === 'STOP').map(({ payload }) => payload.reason);
  const enforcing = row.status === 'enforcement';
  const refusal = reopenRefusal(actor, row, entries, { depth, reopened: later.length > 0 });
  return {
    children: later,
    permissions: {
      advance: writer(actor) && !['closed', 'incomplete', 'enforcement'].includes(row.status),
      retry: writer(actor) && row.status === 'incomplete' && !verdict && retryCount(entries) < maxRetries,
      attest: reviewer && enforcing,
      resolveRisks: reviewer && !verdict && inheritedRisks(entries).some(({ resolution }) => !resolution),
      close: reviewer && enforcing && stops.length === 0,
      closeBlocked: !enforcing ? null : !reviewer ? 'A reviewer who did not propose the case must close it.' : stops.join(' ') || null,
      reopen: !refusal,
      reopenBlocked: refusal && accepted(verdict) !== true && verdict ? refusal[1] : null,
      writeMemory: reviewer && row.status === 'closed' && entries.some(({ payload }) => payload.action === 'verdict_vault_full')
        && !entries.some(({ payload }) => payload.action === 'verdict_ingested'),
    },
  };
}

async function register(client, actor, input, parent) {
  const { title, brief } = input;
  const subject = [title, brief.description, brief.objective, brief.expectedOutcome, brief.newEvidence ?? ''].join(' ');
  const evidence = selectedEvidence(await vaultState(client, actor), brief.sourceIds, subject);
  const row = await createCase(client, actor, title, brief, parent?.row.id ?? null);
  for (const item of evidence) await append(client, row, 'evidence', item.id, item);
  const assumptions = [
    ['description', brief.description], ['objective', brief.objective], ['expected-outcome', brief.expectedOutcome],
    ...(brief.newEvidence ? [['reopening-evidence', brief.newEvidence]] : []),
  ];
  for (const [name, text] of assumptions) {
    const id = `brief-${name}`;
    await append(client, row, 'evidence', id, { id, classification: 'user_assumption', text });
  }
  if (parent) {
    await append(client, row, 'audit', 'lineage', { action: 'lineage', proposers: [...new Set([...proposersOf(parent.row, parent.entries), actor.id])] });
    // Critical risks follow the proposal until a reviewer outside it records how each was resolved.
    const open = inheritedRisks(parent.entries).filter(({ resolution }) => !resolution);
    const raised = payloads(parent.entries, 'verdict')[0].risks.filter(critical);
    const carried = new Map();
    for (const risk of [...open, ...raised]) {
      const identity = JSON.stringify([risk.category, risk.text]);
      if (!carried.has(identity)) carried.set(identity, { riskId: risk.riskId ?? randomUUID(), severity: risk.severity,
        category: risk.category, text: risk.text, actor: risk.actor, fromCaseId: risk.fromCaseId ?? parent.row.id });
    }
    for (const risk of carried.values()) await append(client, row, 'audit', `inherited:${risk.riskId}`, { action: 'inherited_risk', ...risk });
  }
  await append(client, row, 'audit', 'registered', { action: parent ? 'reopened' : 'registered', actor: actor.id, ...(parent && { parentCaseId: parent.row.id }) });
  return publicCase(row, await records(client, row.id));
}

export function courtRoutes({ store, router, verifySession, limits = {} }) {
  const routes = express.Router();
  const locked = (req, fn) => store.run(req.actor, async (client) => {
    const row = await getCase(client, req.params.id, true);
    return fn(client, row, await records(client, row.id));
  });
  const read = async (client, actor, row) => {
    const entries = await records(client, row.id);
    return { ...detail(row, entries), ...await permissions(client, actor, row, entries) };
  };

  routes.get('/cases', async (req, res) => {
    const q = req.query.q;
    const query = q === undefined || q === '' ? '' : required(q, 140, 'search query');
    res.json({ cases: await store.run(req.actor, (client) => listCases(client, query)) });
  });

  routes.post('/cases', async (req, res) => {
    canWrite(req.actor);
    const input = parseBrief(req.body);
    const court = await store.run(req.actor, async (client) => {
      // A fresh case would shed the risks, reviewer rule and reopening limit of the earlier one.
      const earlier = (await unapproved(client, req.actor)).find((row) => sameProposal(row, input));
      if (earlier) {
        throw new Problem(409, `This proposal matches the case “${earlier.title}” (${earlier.id.slice(0, 8)}). Continue, retry or reopen that case.`);
      }
      return register(client, req.actor, input);
    });
    res.status(201).json({ case: court });
  });

  routes.get('/cases/:id', async (req, res) => {
    res.json(await store.run(req.actor, async (client) => read(client, req.actor, await getCase(client, req.params.id, 'share'))));
  });

  routes.post('/cases/:id/advance', async (req, res) => {
    await store.run(req.actor, (client) => getCase(client, req.params.id));
    canWrite(req.actor);
    const key = req.get('Idempotency-Key');
    if (key !== undefined && !/^[A-Za-z0-9._-]{1,100}$/.test(key)) throw new Problem(400, 'Enter a valid idempotency key.');
    const result = await advance(store, router, req.actor, req.params.id, key, { ...limits, verify: verifySession && ((client) => verifySession(req, client)) });
    await verifySession?.(req);
    res.json(result);
  });

  routes.post('/cases/:id/retry', async (req, res) => {
    const status = await locked(req, (client, row) => {
      canWrite(req.actor);
      return retryCase(client, row, req.actor);
    });
    res.json({ status });
  });

  routes.post('/cases/:id/risks/:riskId/resolution', async (req, res) => {
    await locked(req, async (client, row, entries) => {
      requireIndependent(req.actor, row, entries);
      if (payloads(entries, 'verdict').length) throw new Problem(409, 'This case already has a verdict.');
      const risk = inheritedRisks(entries).find(({ riskId }) => riskId === req.params.riskId);
      if (!risk) throw new Problem(404, 'Inherited risk does not exist.');
      if (risk.resolution) throw new Problem(409, 'This risk already has a recorded resolution.');
      await append(client, row, 'audit', `resolution:${risk.riskId}`, { action: 'risk_resolution', riskId: risk.riskId,
        summary: required(req.body?.summary, 1600, 'resolution summary'), reference: required(req.body?.reference, 600, 'evidence reference'),
        reviewer: req.actor.id });
      await touch(client, row);
    });
    res.json({ resolved: req.params.riskId });
  });

  routes.post('/cases/:id/conditions/:conditionId/evidence', async (req, res) => {
    res.json(await locked(req, async (client, row, entries) => {
      requireIndependent(req.actor, row, entries);
      const conditionId = req.params.conditionId;
      const proposers = proposersOf(row, entries);
      const find = () => currentConditions(entries, proposers).find(({ id }) => id === conditionId);
      if (!find()) throw new Problem(404, 'Court condition does not exist.');
      const kind = required(req.body?.kind, 100, 'evidence kind');
      const summary = required(req.body?.summary, 1600, 'evidence summary');
      const reference = required(req.body?.reference, 600, 'evidence reference');
      const key = createHash('sha256').update(JSON.stringify([conditionId, req.actor.id, kindKey(kind), summary, reference])).digest('hex');
      const existing = entries.some((entry) => entry.key === `test_evidence:${key}:0`);
      // A repeated submission reports what is recorded and writes nothing.
      if (existing && row.status !== 'enforcement') {
        return { condition: find(), inspections: detail(row, entries).inspections.slice(-3) };
      }
      if (row.status !== 'enforcement') throw new Problem(409, 'This Court case is no longer accepting condition evidence.');
      if (!existing) {
        entries.push(await append(client, row, 'test_evidence', key, { conditionId, kind, kindKey: kindKey(kind), summary,
          reference, submittedBy: req.actor.id, submittedRole: req.actor.role, submittedAt: new Date().toISOString() }));
        await touch(client, row);
      }
      const inspections = await writeInspections(client, row, entries, req.actor, router);
      return { condition: find(), inspections };
    }));
  });

  routes.post('/cases/:id/close', async (req, res) => {
    res.json(await locked(req, async (client, row, entries) => {
      requireIndependent(req.actor, row, entries);
      if (row.status !== 'enforcement') throw new Problem(409, 'Only a case in enforcement can be closed.');
      if (row.brief.sourceIds.length && req.body?.sourcesReviewed !== true) {
        throw new Problem(400, 'Confirm that you read the attached sources before closing.');
      }
      await closeCase(client, row, req.actor, required(req.body?.summary, 1600, 'closing note'), router);
      return read(client, req.actor, await getCase(client, row.id));
    }));
  });

  routes.post('/cases/:id/memory', async (req, res) => {
    res.json(await locked(req, async (client, row, entries) => {
      requireIndependent(req.actor, row, entries);
      if (row.status !== 'closed' || entries.some(({ payload }) => payload.action === 'verdict_ingested')
        || !entries.some(({ payload }) => payload.action === 'verdict_vault_full')) {
        throw new Problem(409, 'This case has no missing memory record.');
      }
      const closure = entries.find(({ payload }) => payload.action === 'closed_by')?.payload;
      const sourceId = await writeMemory(client, row, entries, req.actor, closure);
      if (!sourceId) throw new Problem(409, 'The department vault is still full.');
      return { sourceId };
    }));
  });

  routes.post('/cases/:id/reopen', async (req, res) => {
    const court = await store.run(req.actor, async (client) => {
      // Locking the parent makes two simultaneous reopenings take turns.
      const row = await getCase(client, req.params.id, true);
      const entries = await records(client, row.id);
      const refusal = reopenRefusal(req.actor, row, entries,
        { depth: (await lineage(client, row)).length, reopened: (await children(client, row.id)).length > 0 });
      if (refusal) throw new Problem(...refusal);
      const reason = required(req.body?.reason, 1200, 'reopening reason');
      const newEvidence = required(req.body?.newEvidence, 3000, 'new evidence');
      if ([row.brief.newEvidence, row.brief.description].includes(newEvidence)) {
        throw new Problem(400, 'Submit evidence beyond the previous brief.');
      }
      const sourceIds = sourcesFrom(req.body?.sourceIds);
      return register(client, req.actor, { title: row.title, brief: { ...row.brief, reason, newEvidence, sourceIds } }, { row, entries });
    });
    res.status(201).json({ case: court });
  });

  routes.get('/models', (_req, res) => res.json(router.list()));
  return routes;
}
