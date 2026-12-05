import { randomUUID } from 'node:crypto';
import { Problem } from '../domain.js';
import { append, claim, getCase, ingestDecision, records, setStatus } from './store.js';
import { classifyArguments } from './evidence.js';
import { candidates, debaters, judges } from './roles.js';
import { positions } from './schema.js';
import { accepted, aggregate, conditionsWithStatus, inspect, kindKey } from './verdict.js';
import { caseCallLimit, judgeCallReserve, parallelLimit } from './router.js';

const select = (entries, kind) => entries.filter((entry) => entry.kind === kind);
export const payloads = (entries, kind) => select(entries, kind).map(({ payload }) => payload);
const taskKey = ({ kind, actor, round = 0 }) => `${kind}:${actor}:${round}`;
const terminal = new Set(['closed', 'incomplete']);
const pauses = new Set(['busy', 'hourly_limit', 'hosted_busy', 'hosted_limit']);
const opening = debaters.map((actor) => ({ kind: 'submission', actor }));
const panel = judges.map((actor) => ({ kind: 'assessment', actor }));

export function missingActors(entries) {
  return [...new Set(payloads(entries, 'audit').filter(({ action }) => action === 'missing').map(({ actor }) => actor))];
}

export function publicCase(row, entries = []) {
  const verdict = payloads(entries, 'verdict')[0];
  const { leaseId: _leaseId, leaseUntil: _leaseUntil, ...visible } = row;
  return { ...visible, decision: verdict?.decision ?? null, score: verdict?.score ?? null, degraded: missingActors(entries).length > 0,
    pendingConditions: currentConditions(entries, row.createdBy).filter(({ status }) => status === 'PENDING').length };
}

const output = (entries, kind) => select(entries, kind).map(({ payload, simulated }) => ({ ...payload, simulated }));
const starts = (entries) => payloads(entries, 'invocation').filter(({ phase }) => phase === 'start');

export function invocations(entries) {
  const results = new Map(payloads(entries, 'invocation').filter(({ phase }) => phase === 'result').map((item) => [item.id, item]));
  return select(entries, 'invocation').filter(({ payload }) => payload.phase === 'start').map(({ payload, simulated }) => {
    const { phase: _phase, ...entry } = results.get(payload.id) ?? { ...payload, duration: null, outcome: 'interrupted_or_pending' };
    return { ...entry, simulated };
  });
}

export function currentConditions(entries, creator) {
  return conditionsWithStatus(payloads(entries, 'condition'), payloads(entries, 'test_evidence'), creator)
    .map((condition) => ({ ...condition, simulated: select(entries, 'condition').find(({ payload }) => payload.id === condition.id).simulated }));
}

export function detail(row, entries) {
  const invoked = invocations(entries);
  const modelByTask = new Map(invoked.filter(({ outcome }) => outcome === 'success')
    .map(({ task, actor, round, provider, model }) => [taskKey({ kind: task, actor, round }), { provider, id: model }]));
  const opinions = (kind) => select(entries, kind).map(({ payload, key, simulated }) =>
    ({ ...payload, model: modelByTask.get(key), simulated }));
  return {
    case: publicCase(row, entries),
    submissions: opinions('submission'), challenges: opinions('challenge'), responses: opinions('response'),
    evidence: output(entries, 'evidence'), assessments: output(entries, 'assessment'), verdict: output(entries, 'verdict')[0] ?? null,
    conditions: currentConditions(entries, row.createdBy), tasks: output(entries, 'task'),
    inspections: output(entries, 'inspection').map((inspection) => ({ ...inspection, model: null })),
    invocations: invoked, audit: output(entries, 'audit').filter(({ action }) => !action.startsWith('step_')),
    missing: missingActors(entries),
  };
}

function complete(entries, task) {
  const key = taskKey(task);
  return entries.some((entry) => entry.key === key || entry.key === `missing:${key}`);
}

function exchanges(entries) {
  const submissions = new Map(payloads(entries, 'submission').map((entry) => [entry.actor, entry]));
  const sorted = candidates.filter((pair) => pair.every((actor) => submissions.has(actor)))
    .map(([from, to]) => ({ from, to, disagreement: Math.abs(positions.indexOf(submissions.get(from).position)
      - positions.indexOf(submissions.get(to).position)) }))
    .sort((a, b) => b.disagreement - a.disagreement);
  const batches = [];
  const usedPairs = new Set();
  for (let round = 1; round <= 2; round += 1) {
    const usedActors = new Set();
    const challenges = [];
    for (const [index, { from, to }] of sorted.entries()) {
      if (usedPairs.has(index) || usedActors.has(from) || usedActors.has(to)) continue;
      usedPairs.add(index);
      usedActors.add(from);
      usedActors.add(to);
      challenges.push({ kind: 'challenge', actor: from, counterpart: to, round });
      if (challenges.length === 2) break;
    }
    batches.push(challenges);
    batches.push(challenges.filter((task) => entries.some(({ key }) => key === taskKey(task))).map((task) =>
      ({ kind: 'response', actor: task.counterpart, counterpart: task.actor, round })));
  }
  return batches;
}

function plan(row, entries) {
  const { status } = row;
  if (status === 'analysis') return { next: 'cross_examination', tasks: opening.filter((task) => !complete(entries, task)).slice(0, parallelLimit) };
  if (status === 'deliberation') return { next: 'verdict', tasks: panel.filter((task) => !complete(entries, task)) };
  if (status === 'cross_examination') {
    for (const batch of exchanges(entries)) {
      const tasks = batch.filter((task) => !complete(entries, task));
      if (tasks.length) return { tasks, next: 'evidence' };
    }
    return { tasks: [], next: 'evidence' };
  }
  return { tasks: [] };
}

function contextFor(row, entries, task) {
  return {
    brief: { title: row.title, ...row.brief },
    evidence: payloads(entries, 'evidence'),
    ...(task.kind !== 'submission' && { submissions: payloads(entries, 'submission') }),
    ...(['response', 'assessment'].includes(task.kind) && { challenges: payloads(entries, 'challenge') }),
    ...(task.kind === 'assessment' && { responses: payloads(entries, 'response'), missing: missingActors(entries) }),
  };
}

function judgeAssignments(router, entries) {
  const prior = new Map(payloads(entries, 'assessment').map(({ actor, model }) => [actor, `${model.provider}/${model.id}`]));
  const taken = new Set(prior.values());
  for (const actor of judges) {
    if (prior.has(actor)) continue;
    const choice = router.judgeChoices(actor, taken).find((key) => !taken.has(key));
    if (choice) {
      taken.add(choice);
      prior.set(actor, choice);
    }
  }
  return prior;
}

async function appendVerdict(client, row, entries, actor, router) {
  const assessments = payloads(entries, 'assessment');
  const opinions = payloads(entries, 'submission');
  const security = opinions.find((opinion) => opinion.actor === 'security_officer');
  const verdict = aggregate(assessments, security?.risks ?? [], row.brief,
    { securityReviewed: Boolean(security), positions: opinions.length });
  if (!verdict) return 'incomplete';
  const simulated = entries.some((entry) => entry.simulated);
  // A full vault must not leave the case stuck: publish the verdict and record the gap.
  let vaultSourceId = null;
  try {
    vaultSourceId = await ingestDecision(client, actor, row, verdict, simulated);
  } catch (error) {
    if (error?.status !== 409) throw error;
  }
  await append(client, row, 'verdict', 'court', verdict, { simulated });
  await append(client, row, 'audit', 'verdict_ingested', { action: vaultSourceId ? 'verdict_ingested' : 'verdict_vault_full', vaultSourceId }, { simulated });
  for (const condition of verdict.conditions) {
    await append(client, row, 'condition', condition.id, { ...condition, kindKey: kindKey(condition.verification) }, { simulated });
  }
  if (!accepted(verdict)) return 'closed';
  await writeInspections(client, row, await records(client, row.id), actor, router);
  return 'enforcement';
}

function planTasks(verdict) {
  return [
    ...verdict.scope.map((text, index) => ({ key: `scope-${index + 1}`, text })),
    ...verdict.conditions.map(({ id, text }) => ({ key: id, text, conditionId: id })),
  ];
}

export async function writeInspections(client, row, entries, actor, router) {
  const verdictEntry = select(entries, 'verdict')[0];
  const round = Math.max(0, ...select(entries, 'inspection').map((record) => record.round)) + 1;
  const verdict = verdictEntry.payload;
  const inspections = inspect({ row, actor, verdict, tasks: [...planTasks(verdict), ...payloads(entries, 'task')],
    conditions: currentConditions(entries, row.createdBy), invoked: starts(entries), router });
  const previous = select(entries, 'inspection').filter((entry) => entry.round === round - 1);
  const changed = inspections.some(({ actor: inspector, decision }) =>
    !previous.some((entry) => entry.actor === inspector && entry.payload.decision === decision));
  for (const inspection of changed ? inspections : []) {
    await append(client, row, 'inspection', inspection.actor, inspection, { round, simulated: verdictEntry.simulated });
  }
  return inspections.map((inspection) => ({ ...inspection, simulated: verdictEntry.simulated, model: null }));
}

function result(status, entries, ran = []) {
  return { status, ran, missing: missingActors(entries), done: terminal.has(status) };
}

async function finishStep(client, row, entries, status, key, ran) {
  const response = result(status, entries, ran);
  await setStatus(client, row, status);
  if (key) await append(client, row, 'audit', key, { action: 'step_receipt', response });
  return response;
}

async function localStep(client, row, entries, actor, router, key) {
  const { status } = row;
  if (status === 'registered') return finishStep(client, row, entries, 'analysis', key, []);
  if (status === 'evidence') {
    for (const evidence of classifyArguments(payloads(entries, 'submission'), payloads(entries, 'evidence'))) {
      const simulated = select(entries, 'submission').some((record) => record.actor === evidence.actor && record.simulated);
      await append(client, row, 'evidence', evidence.id, evidence, { simulated });
    }
    return finishStep(client, row, entries, 'deliberation', key, []);
  }
  if (status === 'verdict') {
    const next = await appendVerdict(client, row, entries, actor, router);
    return finishStep(client, row, entries, next, key, []);
  }
  if (status === 'enforcement') {
    // Evaluate again after new evidence or a provider configuration change.
    const inspections = await writeInspections(client, row, entries, actor, router);
    const next = inspections.some(({ decision }) => decision === 'STOP') ? status : 'closed';
    if (next === 'closed') {
      const verdict = select(entries, 'verdict')[0];
      for (const { key: scopeKey, ...task } of planTasks(verdict.payload)) {
        await append(client, row, 'task', scopeKey, { id: randomUUID(), ...task }, { simulated: verdict.simulated });
      }
    }
    return finishStep(client, row, entries, next, key, inspections.map(({ actor: inspector }) => inspector));
  }
  const next = status === 'deliberation' && !judges.every((judge) =>
    entries.some(({ kind, actor: owner }) => kind === 'assessment' && owner === judge)) ? 'incomplete' : plan(row, entries).next;
  return finishStep(client, row, entries, next, key, []);
}

async function completeModelStep(client, row, entries, step, requestKey) {
  const pending = plan(row, entries);
  let status = pending.tasks.length ? row.status : pending.next;
  if (status === 'verdict' && !judges.every((judge) =>
    entries.some((record) => record.kind === 'assessment' && record.actor === judge))) status = 'incomplete';
  await append(client, row, 'audit', `step-close:${step.id}`, { action: 'step_completed', planId: step.id });
  const response = await finishStep(client, row, entries, status, step.requestKey, step.tasks.map(({ actor }) => actor));
  if (requestKey && requestKey !== step.requestKey) {
    await append(client, row, 'audit', requestKey, { action: 'step_receipt', response });
  }
  return response;
}

export async function advance(store, router, actor, id, requestKey) {
  const lease = randomUUID();
  const key = requestKey && `advance:${requestKey}`;
  const start = await store.run(actor, async (client) => {
    const row = await getCase(client, id, true);
    const entries = await records(client, row.id);
    const receipt = key && entries.find((entry) => entry.key === `audit:${key}:0`);
    if (receipt) return { response: receipt.payload.response };
    if (terminal.has(row.status) || (row.leaseId && row.leaseUntil > new Date())) return { response: result(row.status, entries) };
    const audits = payloads(entries, 'audit');
    const latest = audits.findLast(({ action }) => action === 'step_plan');
    const open = latest && !audits.some(({ action, planId }) => action === 'step_completed' && planId === latest.id);
    const step = open ? latest : { action: 'step_plan', id: lease, requestKey: key, tasks: plan(row, entries).tasks };
    if (!step.tasks.length) return { response: await localStep(client, row, entries, actor, router, key) };
    const tasks = step.tasks.filter((task) => !complete(entries, task));
    if (!tasks.length) return { response: await completeModelStep(client, row, entries, step, key) };
    if (!open) await append(client, row, 'audit', `step-plan:${step.id}`, step);
    await claim(client, row, lease);
    return { row, entries, tasks, step };
  });
  if (start.response) return start.response;

  const withLease = (fn) => store.run(actor, async (client) => {
    const row = await getCase(client, id, true);
    if (row.leaseId !== lease) throw new Problem(409, 'This Court step was replaced. Reload the current case.');
    return fn(client, row);
  });
  const assignments = start.row.status === 'deliberation' ? judgeAssignments(router, start.entries) : new Map();
  const settled = await Promise.allSettled(start.tasks.map(async (task) => {
    const runtime = {
      reserve: (metadata, simulated) => withLease(async (client, row) => {
        const entries = await records(client, row.id);
        const limit = task.kind === 'assessment' ? caseCallLimit : caseCallLimit - judgeCallReserve;
        if (starts(entries).length >= limit) return undefined;
        const invocation = randomUUID();
        await append(client, row, 'invocation', `${invocation}:start`, { id: invocation, phase: 'start', ...metadata }, { simulated });
        return invocation;
      }),
      finish: (invocation, metadata, output, simulated) => withLease(async (client, row) => {
        await append(client, row, 'invocation', `${invocation}:result`, { id: invocation, phase: 'result', ...metadata }, { simulated });
        if (output) {
          const payload = task.kind === 'assessment' ? { ...output, model: { provider: metadata.provider, id: metadata.model } } : output;
          await append(client, row, task.kind, task.actor, payload, { round: task.round, simulated });
        }
      }),
    };
    const judgeModels = task.kind === 'assessment' ? {
      preferred: assignments.get(task.actor),
      excluded: () => new Set([...assignments].filter(([owner]) => owner !== task.actor).map(([, model]) => model)),
      claim: (model) => assignments.set(task.actor, model),
    } : undefined;
    const outcome = await router.run(task, contextFor(start.row, start.entries, task), runtime, judgeModels);
    if (outcome !== 'success' && !pauses.has(outcome)) {
      await withLease((client, row) => append(client, row, 'audit', `missing:${taskKey(task)}`,
        { action: 'missing', actor: task.actor, task: task.kind, reason: outcome }, {
          key: `missing:${taskKey(task)}`, simulated: router.list().simulated,
        }));
    }
    return outcome;
  }));
  const failure = settled.find(({ status }) => status === 'rejected');
  return withLease(async (client, row) => {
    const entries = await records(client, row.id);
    if (failure) {
      await setStatus(client, row, row.status);
      return { failure: failure.reason };
    }
    const ran = start.tasks.filter((task, index) => !pauses.has(settled[index].value)).map(({ actor: role }) => role);
    const response = start.step.tasks.every((task) => complete(entries, task))
      ? await completeModelStep(client, row, entries, start.step, key)
      : await finishStep(client, row, entries, row.status, undefined, ran);
    return { response };
  }).then(({ failure: error, response }) => {
    if (error) throw error;
    return response;
  });
}
