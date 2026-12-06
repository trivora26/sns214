import { randomUUID } from 'node:crypto';
import { Problem } from '../domain.js';
import { append, claim, dailyCalls, getCase, ingestRecord, records, setStatus } from './store.js';
import { courtRecord } from './memory.js';
import { looksLikeInstruction, securityReviewState } from './guard.js';
import { classifyArguments } from './evidence.js';
import { candidates, debaters, judges } from './roles.js';
import { positions } from './schema.js';
import { accepted, aggregate, conditionsWithStatus, inspect, kindKey } from './verdict.js';
import { caseCallLimit, judgeCallReserve, parallelLimit } from './router.js';

const select = (entries, kind) => entries.filter((entry) => entry.kind === kind);
export const payloads = (entries, kind) => select(entries, kind).map(({ payload }) => payload);
const taskKey = ({ kind, actor, round = 0 }) => `${kind}:${actor}:${round}`;
const terminal = new Set(['closed', 'incomplete']);
// Outcomes that say "not now". The task stays open and a later step repeats it.
const pauses = new Set(['busy', 'hourly_limit', 'hosted_busy', 'hosted_limit', 'rate_limit', 'step_timeout', 'daily_limit']);
export const maxRetries = 3;
const stageKinds = { analysis: ['submission'], cross_examination: ['challenge', 'response'], deliberation: ['assessment'] };
const opening = debaters.map((actor) => ({ kind: 'submission', actor }));
const panel = judges.map((actor) => ({ kind: 'assessment', actor }));

const audits = (entries, action) => payloads(entries, 'audit').filter((item) => item.action === action);
export const retryCount = (entries) => audits(entries, 'retry').length;

// A task is missing while it has a recorded failure and no recorded result.
export function missingTasks(entries) {
  const done = new Set(entries.map(({ key }) => key));
  return [...new Map(audits(entries, 'missing')
    .filter(({ task, actor, round = 0 }) => !done.has(taskKey({ kind: task, actor, round })))
    .map(({ task, actor, round = 0, reason }) => [taskKey({ kind: task, actor, round }), { task, actor, round, reason }])).values()];
}
export const missingActors = (entries) => [...new Set(missingTasks(entries).map(({ actor }) => actor))];

// Everyone who wrote a brief in this case's line. None of them may attest, resolve or close.
export const proposersOf = (row, entries) => [...new Set([...(audits(entries, 'lineage')[0]?.proposers ?? []), row.createdBy])];

export function inheritedRisks(entries) {
  const resolved = new Map(audits(entries, 'risk_resolution').map((item) => [item.riskId, item]));
  return audits(entries, 'inherited_risk').map(({ action: _action, ...risk }) => ({ ...risk, resolution: resolved.get(risk.riskId) ?? null }));
}

export function publicCase(row, entries = []) {
  const verdict = payloads(entries, 'verdict')[0];
  const { leaseId: _leaseId, leaseUntil: _leaseUntil, ...visible } = row;
  return { ...visible, decision: verdict?.decision ?? null, score: verdict?.score ?? null, degraded: missingActors(entries).length > 0,
    pendingConditions: currentConditions(entries, proposersOf(row, entries)).filter(({ status }) => status === 'PENDING').length };
}

const output = (entries, kind) => select(entries, kind).map(({ payload, simulated }) => ({ ...payload, simulated }));
const starts = (entries) => payloads(entries, 'invocation').filter(({ phase }) => phase === 'start');
// A call the provider turned away for rate did no work, so it does not use up the case's budget.
function spent(entries) {
  const refused = new Set(payloads(entries, 'invocation').filter(({ outcome }) => outcome === 'rate_limit').map(({ id }) => id));
  return starts(entries).filter(({ id }) => !refused.has(id));
}

export function invocations(entries) {
  const results = new Map(payloads(entries, 'invocation').filter(({ phase }) => phase === 'result').map((item) => [item.id, item]));
  return select(entries, 'invocation').filter(({ payload }) => payload.phase === 'start').map(({ payload, simulated }) => {
    const { phase: _phase, ...entry } = results.get(payload.id) ?? { ...payload, duration: null, outcome: 'interrupted_or_pending' };
    return { ...entry, simulated };
  });
}

export function currentConditions(entries, proposers) {
  return conditionsWithStatus(payloads(entries, 'condition'), payloads(entries, 'test_evidence'), proposers)
    .map((condition) => ({ ...condition, simulated: select(entries, 'condition').find(({ payload }) => payload.id === condition.id).simulated }));
}

export function detail(row, entries) {
  const invoked = invocations(entries);
  const modelByTask = new Map(invoked.filter(({ outcome }) => outcome === 'success')
    .map(({ task, actor, round, provider, model }) => [taskKey({ kind: task, actor, round }), { provider, id: model }]));
  const opinions = (kind) => select(entries, kind).map(({ payload, key, simulated }) =>
    ({ ...payload, model: modelByTask.get(key), simulated }));
  const memory = [...audits(entries, 'verdict_ingested'), ...audits(entries, 'verdict_vault_full')].at(0);
  return {
    case: publicCase(row, entries),
    submissions: opinions('submission'), challenges: opinions('challenge'), responses: opinions('response'),
    evidence: output(entries, 'evidence'), assessments: output(entries, 'assessment'), verdict: output(entries, 'verdict')[0] ?? null,
    conditions: currentConditions(entries, proposersOf(row, entries)), tasks: output(entries, 'task'),
    inspections: output(entries, 'inspection').map((inspection) => ({ ...inspection, model: null })),
    invocations: invoked, audit: select(entries, 'audit').filter(({ payload }) => !payload.action.startsWith('step_'))
      .map(({ payload, simulated, createdAt }) => ({ ...payload, simulated, at: createdAt })),
    missing: missingActors(entries), missingTasks: missingTasks(entries),
    inheritedRisks: inheritedRisks(entries),
    memory: memory ? { sourceId: memory.vaultSourceId, failed: !memory.vaultSourceId } : null,
    closure: audits(entries, 'closed_by')[0] ?? null,
  };
}

function complete(entries, task) {
  const key = taskKey(task);
  const failed = `missing:${key}:${retryCount(entries)}`;
  return entries.some((entry) => entry.key === key || entry.key === failed);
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
  const inherited = inheritedRisks(entries);
  return {
    brief: { title: row.title, ...row.brief },
    // Withheld text stays in the record for people and never reaches a model.
    evidence: payloads(entries, 'evidence').map(({ withheldQuote: _quote, withheldTitle: _title, ...item }) => item),
    ...(inherited.length && { inheritedRisks: inherited.map(({ severity, category, text, resolution }) =>
      ({ severity, category, text, resolution: resolution?.summary ?? 'unresolved' })) }),
    ...(task.kind !== 'submission' && { submissions: payloads(entries, 'submission') }),
    ...(['response', 'assessment'].includes(task.kind) && { challenges: payloads(entries, 'challenge') }),
    ...(task.kind === 'assessment' && { responses: payloads(entries, 'response') }),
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

// Everything in the case that addressed reviewers or models.
function flaggedInputs(row, entries) {
  const sources = payloads(entries, 'evidence').filter((item) => item.flaggedSource || item.classification === 'suspected_instruction')
    .map((item) => `source "${item.title.slice(0, 80).toWellFormed()}"`);
  const brief = Object.entries({ title: row.title, ...row.brief }).filter(([name, value]) => name !== 'sourceIds' && looksLikeInstruction([value].flat().join(' ')))
    .map(([name]) => `the brief field "${name}"`);
  return [...new Set([...brief, ...sources])].slice(0, 6);
}

// A full vault must not leave the case stuck: record the gap so it can be retried.
export async function writeMemory(client, row, entries, actor, closure) {
  const [verdictEntry] = select(entries, 'verdict');
  const record = courtRecord({ row, verdict: verdictEntry.payload, assessments: payloads(entries, 'assessment'),
    evidence: payloads(entries, 'evidence'), conditions: currentConditions(entries, proposersOf(row, entries)), closure,
    simulated: verdictEntry.simulated });
  let vaultSourceId = null;
  try {
    vaultSourceId = await ingestRecord(client, actor, row, record);
  } catch (error) {
    if (error?.status !== 409) throw error;
  }
  const action = vaultSourceId ? 'verdict_ingested' : 'verdict_vault_full';
  const attempt = audits(entries, 'verdict_vault_full').length;
  await append(client, row, 'audit', `${action}:${attempt}`, { action, vaultSourceId }, { simulated: verdictEntry.simulated });
  return vaultSourceId;
}

async function appendVerdict(client, row, entries, actor, router) {
  const assessments = payloads(entries, 'assessment');
  const opinions = payloads(entries, 'submission');
  const security = opinions.find((opinion) => opinion.actor === 'security_officer');
  const subject = [row.title, row.brief.description, row.brief.objective, row.brief.expectedOutcome, ...[row.brief.constraints].flat(),
    row.brief.newEvidence ?? '', ...payloads(entries, 'evidence').map(({ title }) => title ?? '')].join(' ');
  const review = securityReviewState(security, subject);
  const debateRisks = opinions.flatMap((opinion) => opinion.risks.map((risk) => ({ ...risk, actor: opinion.actor })));
  const verdict = aggregate(assessments, debateRisks, row.brief, {
    securityReviewed: review !== 'missing', securityInsufficient: review === 'insufficient', positions: opinions.length,
    flagged: flaggedInputs(row, entries),
    inheritedRisks: inheritedRisks(entries).filter(({ resolution }) => !resolution)
      .map(({ riskId, text, severity, category, actor: raisedBy, fromCaseId }) => ({ riskId, text, severity, category, actor: raisedBy, fromCaseId })),
  });
  if (!verdict) return 'incomplete';
  const simulated = entries.some((entry) => entry.simulated);
  await append(client, row, 'verdict', 'court', { ...verdict, securityReview: review }, { simulated });
  for (const condition of verdict.conditions) {
    await append(client, row, 'condition', condition.id, { ...condition, kindKey: kindKey(condition.verification) }, { simulated });
  }
  const written = await records(client, row.id);
  // Refusals enter memory at once. An approval waits for an independent reviewer to close it.
  if (!accepted(verdict)) {
    await writeMemory(client, row, written, actor);
    return 'closed';
  }
  await writeInspections(client, row, written, actor, router);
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
    conditions: currentConditions(entries, proposersOf(row, entries)), invoked: starts(entries), router });
  const previous = select(entries, 'inspection').filter((entry) => entry.round === round - 1);
  const changed = inspections.some(({ actor: inspector, decision }) =>
    !previous.some((entry) => entry.actor === inspector && entry.payload.decision === decision));
  for (const inspection of changed ? inspections : []) {
    await append(client, row, 'inspection', inspection.actor, inspection, { round, simulated: verdictEntry.simulated });
  }
  return inspections.map((inspection) => ({ ...inspection, simulated: verdictEntry.simulated, model: null }));
}

// Closing is a human act by a reviewer outside the proposal's line. Tasks, the
// memory record and the status change commit together.
export async function closeCase(client, row, actor, summary, router) {
  const entries = await records(client, row.id);
  const inspections = await writeInspections(client, row, entries, actor, router);
  const stopped = inspections.filter(({ decision }) => decision === 'STOP');
  if (stopped.length) throw new Problem(409, stopped.map(({ reason }) => reason).join(' '));
  const [verdict] = select(entries, 'verdict');
  for (const { key, ...task } of planTasks(verdict.payload)) {
    await append(client, row, 'task', key, { id: randomUUID(), ...task }, { simulated: verdict.simulated });
  }
  const closure = { action: 'closed_by', reviewer: actor.id, summary };
  await append(client, row, 'audit', 'closed_by', closure, { simulated: verdict.simulated });
  await writeMemory(client, row, await records(client, row.id), actor, closure);
  await setStatus(client, row, 'closed');
}

// Only failed model tasks run again. Everything already recorded stays.
export async function retryCase(client, row, actor) {
  const entries = await records(client, row.id);
  if (row.status !== 'incomplete' || select(entries, 'verdict').length) throw new Problem(409, 'Only an incomplete case can be retried.');
  const attempt = retryCount(entries);
  if (attempt >= maxRetries) throw new Problem(409, `This case was already retried ${maxRetries} times. Register a new case.`);
  if (spent(entries).length >= caseCallLimit) throw new Problem(409, 'This case used its model call budget. Register a new case.');
  const stage = audits(entries, 'stage_incomplete').at(-1)?.stage ?? 'analysis';
  await append(client, row, 'audit', `retry:${attempt}`, { action: 'retry', actor: actor.id, stage });
  await setStatus(client, row, stage);
  return stage;
}

function result(status, entries, ran = [], paused) {
  return { status, ran, missing: missingActors(entries), done: terminal.has(status), ...(paused && { paused }) };
}

async function finishStep(client, row, entries, next, key, ran, paused) {
  let status = next;
  // A stage with a failed model task never moves on to a verdict.
  if (status !== row.status && missingTasks(entries).some(({ task }) => stageKinds[row.status]?.includes(task))) {
    status = 'incomplete';
    await append(client, row, 'audit', `stage-incomplete:${row.status}:${retryCount(entries)}`, { action: 'stage_incomplete', stage: row.status });
  }
  const response = result(status, entries, ran, paused);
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
    // Evaluate again after new evidence or a provider configuration change. Only a reviewer closes.
    const inspections = await writeInspections(client, row, entries, actor, router);
    return finishStep(client, row, entries, status, key, inspections.map(({ actor: inspector }) => inspector));
  }
  return finishStep(client, row, entries, plan(row, entries).next, key, []);
}

async function completeModelStep(client, row, entries, step, requestKey) {
  const pending = plan(row, entries);
  const status = pending.tasks.length ? row.status : pending.next;
  await append(client, row, 'audit', `step-close:${step.id}`, { action: 'step_completed', planId: step.id });
  const response = await finishStep(client, row, entries, status, step.requestKey, step.tasks.map(({ actor }) => actor));
  if (requestKey && requestKey !== step.requestKey) {
    await append(client, row, 'audit', requestKey, { action: 'step_receipt', response });
  }
  return response;
}

export async function advance(store, router, actor, id, requestKey, { verify, dailyLimit = 600, stepMs = 100_000 } = {}) {
  const lease = randomUUID();
  const key = requestKey && `advance:${requestKey}`;
  const start = await store.run(actor, async (client) => {
    const row = await getCase(client, id, true);
    const entries = await records(client, row.id);
    const receipt = key && entries.find((entry) => entry.key === `audit:${key}:0`);
    if (receipt) return { response: receipt.payload.response };
    if (terminal.has(row.status) || (row.leaseId && row.leaseUntil > new Date())) return { response: result(row.status, entries) };
    const history = payloads(entries, 'audit');
    const latest = history.findLast(({ action }) => action === 'step_plan');
    const open = latest && !history.some(({ action, planId }) => action === 'step_completed' && planId === latest.id);
    const step = open ? latest : { action: 'step_plan', id: lease, requestKey: key, tasks: plan(row, entries).tasks };
    if (!step.tasks.length) return { response: await localStep(client, row, entries, actor, router, key) };
    const tasks = step.tasks.filter((task) => !complete(entries, task));
    if (!tasks.length) return { response: await completeModelStep(client, row, entries, step, key) };
    if (!open) await append(client, row, 'audit', `step-plan:${step.id}`, step);
    await claim(client, row, lease);
    return { row, entries, tasks, step };
  });
  if (start.response) return start.response;

  const withLease = (fn, { check = true } = {}) => store.run(actor, async (client) => {
    if (check) await verify?.(client);
    const row = await getCase(client, id, true);
    if (row.leaseId !== lease) throw new Problem(409, 'This Court step was replaced. Reload the current case.');
    return fn(client, row);
  });
  const deadline = Date.now() + stepMs;
  const assignments = start.row.status === 'deliberation' ? judgeAssignments(router, start.entries) : new Map();
  const settled = await Promise.allSettled(start.tasks.map(async (task) => {
    const runtime = {
      deadline,
      // A session that ended stops further calls and keeps late output out of the record.
      reserve: async (metadata, simulated) => {
        return withLease(async (client, row) => {
          const entries = await records(client, row.id);
          const limit = task.kind === 'assessment' ? caseCallLimit : caseCallLimit - judgeCallReserve;
          if (spent(entries).length >= limit) return undefined;
          if (!simulated && await dailyCalls(client) >= dailyLimit) return false;
          const invocation = randomUUID();
          await append(client, row, 'invocation', `${invocation}:start`, { id: invocation, phase: 'start', ...metadata }, { simulated });
          return invocation;
        });
      },
      finish: async (invocation, metadata, output, simulated) => {
        return withLease(async (client, row) => {
          await append(client, row, 'invocation', `${invocation}:result`, { id: invocation, phase: 'result', ...metadata }, { simulated });
          if (output) {
            const payload = task.kind === 'assessment' ? { ...output, model: { provider: metadata.provider, id: metadata.model } } : output;
            await append(client, row, task.kind, task.actor, payload, { round: task.round, simulated });
          }
        });
      },
    };
    const judgeModels = task.kind === 'assessment' ? {
      preferred: assignments.get(task.actor),
      excluded: () => new Set([...assignments].filter(([owner]) => owner !== task.actor).map(([, model]) => model)),
      claim: (model) => assignments.set(task.actor, model),
    } : undefined;
    const outcome = await router.run(task, contextFor(start.row, start.entries, task), runtime, judgeModels);
    if (outcome !== 'success' && !pauses.has(outcome)) {
      await withLease(async (client, row) => {
        const attempt = retryCount(await records(client, row.id));
        const missing = `missing:${taskKey(task)}:${attempt}`;
        await append(client, row, 'audit', missing, { action: 'missing', actor: task.actor, task: task.kind, round: task.round ?? 0, reason: outcome },
          { key: missing, simulated: router.list().simulated });
      });
    }
    return outcome;
  }));
  const failure = settled.find(({ status }) => status === 'rejected');
  // A session that ended mid-step writes nothing more, but must not leave the case locked for ten minutes.
  const release = () => withLease(async (client, row) => { await setStatus(client, row, row.status); }, { check: false });
  return withLease(async (client, row) => {
    const entries = await records(client, row.id);
    if (failure) {
      await setStatus(client, row, row.status);
      return { failure: failure.reason };
    }
    const paused = settled.map(({ value }) => value).find((outcome) => pauses.has(outcome));
    const ran = start.tasks.filter((task, index) => !pauses.has(settled[index].value)).map(({ actor: role }) => role);
    const response = start.step.tasks.every((task) => complete(entries, task))
      ? await completeModelStep(client, row, entries, start.step, key)
      : await finishStep(client, row, entries, row.status, undefined, ran, paused);
    return { response };
  }).catch(async (error) => {
    if (error?.status === 401) await release().catch(() => {});
    throw error;
  }).then(({ failure: error, response }) => {
    if (error) throw error;
    return response;
  });
}
