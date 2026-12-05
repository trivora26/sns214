import express from 'express';
import { createHash } from 'node:crypto';
import { Problem } from '../domain.js';
import { parseBrief, required, selectedEvidence, sourcesFrom } from './evidence.js';
import { append, createCase, getCase, listCases, records, touch, vaultState } from './store.js';
import { advance, currentConditions, detail, payloads, publicCase, writeInspections } from './workflow.js';
import { critical, kindKey } from './verdict.js';

function canWrite(actor) {
  if (!['contributor', 'reviewer'].includes(actor.role)) throw new Problem(403, 'This account has read-only access.');
}

async function register(client, actor, input, parentId = null) {
  const { title, brief } = input;
  const evidence = selectedEvidence(await vaultState(client, actor), brief.sourceIds);
  const row = await createCase(client, actor, title, brief, parentId);
  for (const item of evidence) await append(client, row, 'evidence', item.id, item);
  const assumptions = [
    ['description', brief.description], ['objective', brief.objective], ['expected-outcome', brief.expectedOutcome],
    ...(brief.newEvidence ? [['reopening-evidence', brief.newEvidence]] : []),
  ];
  for (const [name, text] of assumptions) {
    const id = `brief-${name}`;
    await append(client, row, 'evidence', id, { id, classification: 'user_assumption', text });
  }
  await append(client, row, 'audit', 'registered', { action: parentId ? 'reopened' : 'registered', actor: actor.id, ...(parentId && { parentCaseId: parentId }) });
  return publicCase(row);
}

export function courtRoutes({ store, router, verifySession }) {
  const routes = express.Router();

  routes.get('/cases', async (req, res) => {
    const q = req.query.q;
    const query = q === undefined || q === '' ? '' : required(q, 140, 'search query');
    res.json({ cases: await store.run(req.actor, (client) => listCases(client, query)) });
  });

  routes.post('/cases', async (req, res) => {
    canWrite(req.actor);
    const input = parseBrief(req.body);
    const court = await store.run(req.actor, (client) => register(client, req.actor, input));
    res.status(201).json({ case: court });
  });

  routes.get('/cases/:id', async (req, res) => {
    const court = await store.run(req.actor, async (client) => {
      const row = await getCase(client, req.params.id, 'share');
      return detail(row, await records(client, row.id));
    });
    res.json(court);
  });

  routes.post('/cases/:id/advance', async (req, res) => {
    await store.run(req.actor, (client) => getCase(client, req.params.id));
    canWrite(req.actor);
    const key = req.get('Idempotency-Key');
    if (key !== undefined && !/^[A-Za-z0-9._-]{1,100}$/.test(key)) throw new Problem(400, 'Enter a valid idempotency key.');
    const result = await advance(store, router, req.actor, req.params.id, key);
    await verifySession?.(req);
    res.json(result);
  });

  routes.post('/cases/:id/conditions/:conditionId/evidence', async (req, res) => {
    const result = await store.run(req.actor, async (client) => {
      const row = await getCase(client, req.params.id, true);
      if (req.actor.role !== 'reviewer' || row.createdBy === req.actor.id) {
        throw new Problem(403, 'A reviewer other than the case creator must attest condition evidence.');
      }
      const entries = await records(client, row.id);
      const conditionId = req.params.conditionId;
      if (!currentConditions(entries, row.createdBy).some(({ id }) => id === conditionId)) throw new Problem(404, 'Court condition does not exist.');
      const kind = required(req.body?.kind, 100, 'evidence kind');
      const summary = required(req.body?.summary, 1600, 'evidence summary');
      const reference = required(req.body?.reference, 600, 'evidence reference');
      const key = createHash('sha256').update(JSON.stringify([conditionId, req.actor.id, kindKey(kind), summary, reference])).digest('hex');
      const existing = entries.some((entry) => entry.key === `test_evidence:${key}:0`);
      if (!existing) {
        if (row.status !== 'enforcement') throw new Problem(409, 'This Court case is no longer accepting condition evidence.');
        const entry = await append(client, row, 'test_evidence', key, { conditionId, kind, kindKey: kindKey(kind), summary,
          reference, submittedBy: req.actor.id, submittedRole: req.actor.role, submittedAt: new Date().toISOString() });
        entries.push(entry);
        await touch(client, row);
      }
      const inspections = await writeInspections(client, row, entries, req.actor, router);
      return { condition: currentConditions(entries, row.createdBy).find(({ id }) => id === conditionId), inspections };
    });
    res.json(result);
  });

  routes.post('/cases/:id/reopen', async (req, res) => {
    const court = await store.run(req.actor, async (client) => {
      const parent = await getCase(client, req.params.id);
      canWrite(req.actor);
      const [verdict] = payloads(await records(client, parent.id), 'verdict');
      if (!['REJECTED', 'DEFERRED'].includes(verdict?.decision)) throw new Problem(409, 'Only rejected or deferred cases can be reopened.');
      if (verdict.risks.some(critical) && req.actor.role !== 'reviewer') {
        throw new Problem(403, 'A reviewer must reopen a case rejected for critical risk.');
      }
      const reason = required(req.body?.reason, 1200, 'reopening reason');
      const newEvidence = required(req.body?.newEvidence, 3000, 'new evidence');
      if ([parent.brief.newEvidence, parent.brief.description].includes(newEvidence)) {
        throw new Problem(400, 'Submit evidence beyond the previous brief.');
      }
      const sourceIds = sourcesFrom(req.body?.sourceIds);
      return register(client, req.actor, { title: parent.title, brief: { ...parent.brief, reason, newEvidence, sourceIds } }, parent.id);
    });
    res.status(201).json({ case: court });
  });

  routes.get('/models', (_req, res) => res.json(router.list()));
  return routes;
}
