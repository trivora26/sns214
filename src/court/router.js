import { setTimeout as delay } from 'node:timers/promises';
import { groqMaxOutput, invokeProvider, registry, simulate } from './providers.js';
import { instruction, parseOutput, schemaFor } from './schema.js';
import { roles } from './roles.js';

const defaultHourly = 120;
const windowMs = 60_000;
const retryLimit = 2;
// Real models take several seconds for a full structured opinion.
const attemptTimeoutMs = 60_000;
const circuitThreshold = 5;
export const caseCallLimit = 60;
export const judgeCallReserve = 12;
export const parallelLimit = 4;
// Groq meters tokens per minute for each model, and four parallel calls spent that in seconds.
const groqParallel = 2;
const groqTokenBudget = 7000;
const paceWaitMs = 15_000;
export const processBudget = { recent: [], active: 0, models: new Map(), windows: new Map(), tokens: new Map() };

const dataInput = (context) => '<COURT_UNTRUSTED_DATA>\n' + JSON.stringify(context)
  .replace(/[<>&]/g, (character) => '\\u00' + character.charCodeAt(0).toString(16)) + '\n</COURT_UNTRUSTED_DATA>';

function compact(value) {
  if (typeof value === 'string' && value.length > 120) return value.slice(0, 117).toWellFormed() + '…';
  if (Array.isArray(value)) return value.map(compact);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, compact(item)]));
  return value;
}

// For small context windows: source and brief evidence stays, each opinion keeps its
// stance, first argument and every risk. The verdict rule still reads the full records.
function digest(context) {
  return compact({ ...context, excerptsTruncated: true,
    ...(context.evidence && { evidence: context.evidence.filter((item) => !item.actor)
      .map(({ id, classification, quote, text }) => ({ id, classification, ...(quote ? { quote } : { text }) })) }),
    ...(context.submissions && { submissions: context.submissions.map(({ actor, position, recommendation, arguments: claims, risks }) =>
      ({ actor, position, recommendation, arguments: claims?.slice(0, 1), risks })) }),
  });
}

const modelKey = (model) => `${model.provider}/${model.id}`;
const rateRemaining = (model, windows, now) => {
  const current = windows.get(model.provider);
  return current?.until > now ? current.remaining : 60;
};
const eligible = (entry, states, windows, now) => (states.get(modelKey(entry))?.opensUntil ?? 0) <= now &&
  rateRemaining(entry, windows, now) > 0;

function withTimeout(call) {
  const controller = new AbortController();
  let timer;
  return Promise.race([
    call(controller.signal),
    new Promise((resolve) => {
      timer = setTimeout(() => {
        resolve({ outcome: 'timeout' });
        controller.abort();
      }, attemptTimeoutMs);
    }),
  ]).catch(() => ({ outcome: 'provider_error' })).finally(() => clearTimeout(timer));
}

export function createCourtRouter({ env, adaption, groq, allowOllama, request = fetch, reserveHosted, budget = processBudget }) {
  const simulated = env.NODE_ENV === 'test' && env.COURT_SIMULATED === 'true';
  const models = registry({ env, adaption, allowOllama, simulated, groq });
  const limit = Number(env.COURT_HOURLY_LIMIT?.trim() || defaultHourly);
  const hourly = Number.isSafeInteger(limit) && limit >= 0 ? limit : defaultHourly;
  const states = budget.models;
  const windows = budget.windows;

  function list() {
    return { providers: [...new Set(models.map(({ provider }) => provider))].map((provider) => ({
      provider, models: models.filter((model) => model.provider === provider).map((model) => ({
        id: model.id, tags: model.tags, status: eligible(model, states, windows, Date.now()) ? 'available' : 'unavailable',
      })),
    })), simulated };
  }

  function choices(actor, excluded, preferred, first) {
    const now = Date.now();
    const tag = roles[actor].tag;
    return models.filter((model) => eligible(model, states, windows, now)).sort((a, b) =>
      Number(excluded.has(modelKey(a))) - Number(excluded.has(modelKey(b))) ||
      (first
        ? Number(modelKey(b) === preferred) - Number(modelKey(a) === preferred)
        : Number(a.provider === preferred) - Number(b.provider === preferred)) ||
      Number(b.tags.includes(tag)) - Number(a.tags.includes(tag)) ||
      (states.get(modelKey(a))?.failures ?? 0) - (states.get(modelKey(b))?.failures ?? 0) ||
      rateRemaining(b, windows, now) - rateRemaining(a, windows, now) ||
      (states.get(modelKey(a))?.latency ?? 0) - (states.get(modelKey(b))?.latency ?? 0) ||
      a.contextLimit - b.contextLimit);
  }

  function update(model, outcome, rate, duration) {
    const key = modelKey(model);
    const before = states.get(key);
    const failures = outcome === 'success' ? 0 : (before?.failures ?? 0) + 1;
    states.set(key, { failures, latency: before ? (before.latency + duration) / 2 : duration,
      opensUntil: failures >= circuitThreshold ? Date.now() + windowMs : 0 });
    // Groq limits each model separately: rest the one that refused for as long as it asks.
    if (model.provider === 'groq' && outcome === 'rate_limit') {
      states.get(key).opensUntil = Date.now() + Math.min(Math.max(rate?.retryMs ?? 20_000, 1000), windowMs);
      states.get(key).limited = true;
    }
    if (model.provider === 'adaption' && (rate?.remaining !== undefined || outcome === 'rate_limit')) {
      const previous = windows.get(model.provider);
      const available = outcome === 'rate_limit' ? 0 : rate.remaining;
      windows.set(model.provider, {
        remaining: previous?.until > Date.now() ? Math.min(previous.remaining, available) : available,
        until: previous?.until > Date.now() && outcome !== 'rate_limit' ? previous.until : Date.now() + Math.max(windowMs, rate?.retryMs ?? 0),
      });
    }
  }

  function reserveRate(model, now) {
    if (model.provider !== 'adaption') return undefined;
    let current = windows.get(model.provider);
    if (!current || current.until <= now) {
      current = { remaining: 60, until: now + windowMs };
      windows.set(model.provider, current);
    }
    current.remaining -= 1;
    return () => { current.remaining += 1; };
  }

  // Groq counts the input plus the largest answer a call may give against a model's per-minute tokens.
  // Wait, for a bounded time, until this call fits; otherwise let the router use another model or pause.
  async function pace(model, estimate, deadline) {
    const log = (budget.tokens ??= new Map());
    const key = modelKey(model);
    const stop = Math.min(deadline ?? Infinity, Date.now() + paceWaitMs);
    // At most two Groq calls run at once; the rest wait their turn inside the same bound.
    while ((budget.groqActive ?? 0) >= groqParallel) {
      if (Date.now() + 100 > stop) return undefined;
      await delay(100);
    }
    budget.groqActive = (budget.groqActive ?? 0) + 1;
    for (;;) {
      const now = Date.now();
      const kept = (log.get(key) ?? []).filter((entry) => now - entry.time < windowMs);
      log.set(key, kept);
      const used = kept.reduce((sum, entry) => sum + entry.tokens, 0);
      if (used + estimate <= groqTokenBudget || !kept.length) {
        const entry = { time: now, tokens: estimate };
        kept.push(entry);
        return entry;
      }
      const wait = kept[0].time + windowMs - now + 50;
      if (now + wait > stop) {
        budget.groqActive -= 1;
        return undefined;
      }
      await delay(wait);
    }
  }

  async function attempt(model, task, context, schema, runtime, { retries, fallback, correction }) {
    const now = Date.now();
    budget.recent = budget.recent.filter((time) => now - time.time < 3_600_000);
    if (budget.recent.length >= hourly) return 'hourly_limit';
    if (!eligible(model, states, windows, now)) return 'unavailable';
    if (budget.active >= parallelLimit) return 'busy';
    const releaseHosted = model.provider === 'adaption' && reserveHosted ? reserveHosted() : undefined;
    if (typeof releaseHosted === 'string') return releaseHosted;
    budget.active += 1;
    // A synchronous reservation prevents overlapping calls from claiming the final hourly slot.
    const releaseRate = reserveRate(model, now);
    const slot = { time: now };
    budget.recent.push(slot);
    let reserved;
    let paced;
    try {
      const metadata = { provider: model.provider, model: model.id, task: task.kind, actor: task.actor,
        round: task.round ?? 0, start: new Date(now).toISOString(), retries, fallback };
      const input = dataInput(context);
      const instructions = instruction(task, schema, correction);
      if (!simulated && model.provider === 'groq') {
        paced = await pace(model, Math.ceil((Buffer.byteLength(input) + Buffer.byteLength(instructions)) / 3) + groqMaxOutput, runtime.deadline);
        // Nothing was sent or recorded; the caller tries another model or pauses and waits.
        if (!paced) return 'rate_limit';
      }
      try {
        reserved = await runtime.reserve(metadata, simulated);
      } finally {
        if (!reserved && paced) paced.tokens = 0;
      }
      if (reserved === false) return 'daily_limit';
      if (!reserved) return 'case_limit';
      const result = await withTimeout(async (signal) => simulated
        ? { text: JSON.stringify(simulate(task, context)) }
        : invokeProvider(model, { adaption, groq, request, instructions, input, signal }));
      const output = parseOutput(result.text, schema);
      const duration = Date.now() - now;
      const outcome = result.outcome ?? (output ? 'success' : 'invalid_output');
      update(model, outcome, result.rate, duration);
      if (paced && result.usage?.totalTokens !== undefined) paced.tokens = result.usage.totalTokens;
      await runtime.finish(reserved, { ...metadata, duration, outcome, tokens: result.usage, ...(result.rate?.limit && { rateLimit: result.rate.limit }) }, output, simulated);
      return outcome;
    } finally {
      if (!reserved) {
        budget.recent = budget.recent.filter((entry) => entry !== slot);
        releaseRate?.();
      }
      budget.active -= 1;
      if (paced) budget.groqActive -= 1;
      releaseHosted?.();
    }
  }

  async function run(task, context, runtime, judgeModels) {
    const attempted = new Set();
    let firstProvider;
    let correctionUsed = false;
    let lastOutcome = 'unavailable';
    let retriesRemaining = retryLimit;
    const refs = (context.evidence ?? []).map(({ id }) => id);
    const schema = schemaFor(task, refs);
    const size = (packet) => Buffer.byteLength(dataInput(packet)) + Buffer.byteLength(instruction(task, schema, false)) + 2600;
    const fullSize = size(context);
    let shorter;
    while (attempted.size < 3) {
      const first = !attempted.size;
      const candidates = choices(task.actor, judgeModels?.excluded() ?? new Set(),
        first ? judgeModels?.preferred : firstProvider, first).filter((entry) => !attempted.has(modelKey(entry)));
      if (!candidates.length) {
        // A closed rate window is a reason to wait, never a missing opinion.
        if (!attempted.size && models.some((model) => rateRemaining(model, windows, Date.now()) <= 0
          || (states.get(modelKey(model))?.limited && states.get(modelKey(model)).opensUntil > Date.now()))) return 'rate_limit';
        break;
      }
      let packet = context;
      let model = candidates.find((entry) => fullSize <= entry.contextLimit);
      if (!model) {
        shorter ??= { ...compact(context), excerptsTruncated: true };
        let shortSize = size(shorter);
        model = candidates.find((entry) => shortSize <= entry.contextLimit);
        packet = shorter;
        if (!model) {
          packet = digest(context);
          shortSize = size(packet);
          model = candidates.find((entry) => shortSize <= entry.contextLimit);
          if (!model) return 'context_limit';
        }
      }
      attempted.add(modelKey(model));
      judgeModels?.claim(modelKey(model));
      firstProvider ??= model.provider;
      let correction = false;
      for (let retries = 0; retries <= retryLimit; retries += 1) {
        if (retries > 0) {
          if (!retriesRemaining) break;
          retriesRemaining -= 1;
          await delay(80 * 2 ** (retryLimit - retriesRemaining - 1));
        }
        // The first call always runs; later ones only inside the step's time allowance.
        if ((attempted.size > 1 || retries > 0) && Date.now() > (runtime.deadline ?? Infinity)) return 'step_timeout';
        const outcome = await attempt(model, task, packet, schema, runtime, { retries, fallback: !first, correction });
        if (['success', 'busy', 'hourly_limit', 'case_limit', 'daily_limit'].includes(outcome)) return outcome;
        lastOutcome = outcome;
        if (outcome === 'invalid_output' && !correctionUsed && retries < retryLimit) {
          correctionUsed = true;
          correction = true;
          continue;
        }
        if (correction || !['provider_error', 'timeout'].includes(outcome)) break;
      }
    }
    return lastOutcome;
  }

  return { list, run, judgeChoices: (actor, excluded) => choices(actor, excluded, undefined, true).map(modelKey),
    allowsProvider: (provider) => models.some((model) => model.provider === provider) };
}
