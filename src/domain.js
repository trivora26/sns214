import { createHash, randomUUID } from 'node:crypto';

export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const now = () => new Date().toISOString();
const hash = (text) => createHash('sha256').update(text).digest('hex');
const requireValue = (condition, status, message) => {
  if (!condition) throw new Problem(status, message);
};
export const kinds = ['policy', 'decision', 'runbook', 'project', 'incident', 'issue', 'meeting', 'report'];
export const dispositions = ['confirmed valid', 'updated', 'superseded', 'disputed', 'no longer applicable'];
export const empty = () => ({ sources: [], changes: [], discoveries: [], events: [] });
export const getSource = (state, id) => state.sources.find((source) => source.id === id);
export const activeVersion = (source) => source.versions.find((version) => version.id === source.current);

export function versionStatus(state, source, entry) {
  if (entry.id === source.current) {
    return ['superseded', 'disputed', 'no longer applicable'].includes(source.status) ? source.status : 'current';
  }
  const proposed = state.changes.find((change) => change.proposed === entry.id);
  if (proposed?.status === 'review required') return 'proposed';
  if (proposed?.status === 'rejected') return 'rejected';
  return 'historical';
}
function audit(state, actor, action, data) {
  requireValue(state.events.length < 5000, 409, 'This workspace reached its audit capacity.');
  state.events.unshift({ id: randomUUID(), at: now(), actor: actor.id, action, ...data });
}

function field(value, max, label, required = true) {
  requireValue(typeof value === 'string' && value.length <= max && (!required || value.trim()), 400, `Enter a valid ${label} (up to ${max} characters).`);
  // PostgreSQL jsonb cannot store NUL or unpaired surrogates.
  requireValue(value.isWellFormed() && !value.includes('\0'), 400, `The ${label} contains unsupported characters.`);
  return value.trim();
}

function version(text, source, actor, origin) {
  return { id: randomUUID(), number: source.versions.length + 1, text, hash: hash(text), at: now(), by: actor.id, origin,
    ...(source.generated && { generated: source.generated }) };
}

const collapse = (text) => text.replace(/\s+/g, ' ').trim();
// Lines that carry structure of their own: indentation, headings, list and table
// markers, quotes, fences and "label:" fields. Other lines are soft wraps.
const structuralLine = /^(\s|#{1,6}\s|[-*+•]\s|\d{1,3}[.)]\s|[a-zA-Z][.)]\s|>|\||```|~~~|[^:\n]{1,40}:(\s|$))/;

// "key = value" or "key: value" on a line of its own.
const settingLine = /^\s*(?:[\w$.\-[\]]+\s*=\s*\S|[\w.\-]+:(?:\s*\S+)?\s*$)/;
const numberedLine = /^\s*\d{1,3}[.)]\s/;

// Paragraphs of a text: soft-wrapped lines stay together, while blank lines,
// headings, list items, table rows, fenced lines and settings stay apart.
function paragraphs(text) {
  const units = [];
  let unit;
  let fenced = false;
  let heading = '';
  for (const { 0: line, index } of text.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
    const bare = line.trim();
    const fence = /^(```|~~~)/.test(bare);
    if (fence) fenced = !fenced;
    if (!bare) {
      unit = undefined;
      continue;
    }
    const setting = settingLine.test(bare);
    // A wrapped line can begin with a number ("... is\n7. Then"); that is not a list.
    const wrappedNumber = unit && numberedLine.test(bare) && !numberedLine.test(unit.first) && !/[.!?:]$/.test(unit.last);
    const marked = structuralLine.test(bare) && !wrappedNumber && !/^\p{Ll}[^:\n]{0,39}:(\s|$)/u.test(bare);
    const title = /^#{1,6}\s/.test(bare) || /^[^.!?=]{1,80}:$/.test(bare);
    if (!unit || fenced || fence || setting || marked) {
      unit = { start: index, first: bare, heading };
      units.push(unit);
    }
    unit.end = index + line.trimEnd().length;
    unit.last = bare;
    if (title && unit.first === bare) heading = bare;
    if (fenced || fence || setting || title || /^(\||([-=*_])\2{2,}$)/.test(bare)) unit = undefined;
  }
  return units;
}

// A sentence ends at punctuation followed by space, so "2.5" and "prod.retryLimit"
// stay whole. A following lowercase word, or "e.g.", "i.e." or "approx.", means
// the sentence goes on.
const sentenceEnd = /(?<![.!?]|\b(?:e\.g|i\.e|approx))[.!?]+["'”’)\]]*(?=\s+(?![\s\p{Ll}])|\s*$)/gu;

function segments(text) {
  return paragraphs(text).flatMap(({ start: from, end: to, heading }, paragraph) => {
    const unit = text.slice(from, to);
    const cuts = [...unit.matchAll(sentenceEnd)].map((match) => match.index + match[0].length);
    const result = [];
    let previous = 0;
    for (const cut of [...cuts, unit.length]) {
      const sentence = unit.slice(previous, cut);
      const offset = from + previous;
      previous = cut;
      if (!/[^\s.!?]/.test(sentence)) continue;
      for (let cursor = 0, end = 0; cursor < sentence.length; cursor = end) {
        end = cursor + 560;
        // Prefer to break an over-long sentence between words, never inside a number.
        const space = end < sentence.length ? sentence.slice(cursor, end).search(/\s\S*$/) : -1;
        if (space > 280) end = cursor + space;
        else if (/[\uD800-\uDBFF]/.test(sentence.charAt(end - 1))) end += 1; // keep surrogate pairs whole
        const raw = sentence.slice(cursor, end);
        if (!raw.trim()) continue;
        const start = offset + cursor + raw.length - raw.trimStart().length;
        result.push({ start, end: start + raw.trim().length, quote: raw.trim(), paragraph, heading });
      }
    }
    return result;
  });
}

export function passages(version) {
  return segments(version.text).map(({ start, end, quote }) => ({ start, end, quote }));
}

// Canonical form that ignores only soft wrapping and repeated spacing.
function layout(text) {
  const units = [];
  let open = false;
  let fenced = false;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      units.push(line.trimEnd());
      open = false;
    } else if (fenced) {
      units.push(line);
    } else if (!line.trim()) {
      if (units.at(-1) !== '') units.push('');
      open = false;
    } else {
      if (open && !structuralLine.test(line)) units[units.length - 1] += ` ${collapse(line)}`;
      else units.push(line.match(/^[ \t]*/)[0] + collapse(line));
      open = !/^\s*(#{1,6}\s|\||([-=*_])\2{2,}\s*$)/.test(line);
    }
  }
  return JSON.stringify(units);
}

// Entries of one passage list left over after matching duplicates one for one.
function unmatched(entries, others) {
  const counts = new Map();
  for (const { quote } of others) counts.set(collapse(quote), (counts.get(collapse(quote)) ?? 0) + 1);
  return entries.filter(({ quote }) => {
    const left = counts.get(collapse(quote)) ?? 0;
    if (left) counts.set(collapse(quote), left - 1);
    return !left;
  });
}

// kind: 'formatting' (not material), 'content', 'reordered' or 'structural'.
export function diff(before, after) {
  if (layout(before.text) === layout(after.text)) return { kind: 'formatting', removed: [], added: [] };
  const old = passages(before);
  const next = passages(after);
  const removed = unmatched(old, next);
  const added = unmatched(next, old);
  const order = (entries) => JSON.stringify(entries.map(({ quote }) => collapse(quote)));
  const kind = removed.length || added.length ? 'content' : order(old) === order(next) ? 'structural' : 'reordered';
  return { kind, removed, added };
}

// Breadth-first over the whole workspace graph: each record is visited once, so
// cycles terminate and every path is a shortest one. An inconsistent graph blocks
// the operation instead of returning a partial answer.
export function impact(state, root) {
  const complete = (condition) => requireValue(condition, 409, 'Dependency impact could not be computed completely, so this change is blocked.');
  const ids = new Set(state.sources.map((source) => source.id));
  complete(ids.size === state.sources.length && ids.has(root));
  const dependents = new Map();
  for (const source of state.sources) {
    complete(Array.isArray(source.dependencies));
    for (const dependency of new Set(source.dependencies)) {
      complete(ids.has(dependency));
      if (!dependents.has(dependency)) dependents.set(dependency, []);
      dependents.get(dependency).push(source);
    }
  }
  const queue = [[root]];
  const seen = new Set([root]);
  const affected = [];
  for (const path of queue) {
    for (const source of dependents.get(path.at(-1)) ?? []) {
      if (seen.has(source.id)) continue;
      complete(activeVersion(source));
      seen.add(source.id);
      const next = [...path, source.id];
      affected.push({
        sourceId: source.id, base: source.current, baseStatus: source.status, path: next,
        priority: next.length === 2 ? 'direct' : 'transitive', status: 'review required',
      });
      queue.push(next);
    }
  }
  return affected;
}

const aliases = {
  retry: 'retry', retries: 'retry', retried: 'retry', retrying: 'retry', attempts: 'retry',
  timeout: 'timeout', timeouts: 'timeout', stalls: 'timeout', stalled: 'timeout', hanging: 'timeout',
  refresh: 'refresh', renewal: 'refresh', renewing: 'refresh', renew: 'refresh',
  auth: 'auth', authentication: 'auth', credentials: 'auth', credential: 'auth', token: 'auth', tokens: 'auth', session: 'auth', sessions: 'auth',
  cache: 'cache', cached: 'cache', caching: 'cache', production: 'production', prod: 'production', live: 'production',
  limits: 'limit', max: 'limit', maximum: 'limit', cap: 'limit', policy: 'policy', policies: 'policy',
};
const stop = new Set('a an the is are was were i we you to for in of on about what whats how many can could did do does why did our now it and or use as at by which tell me this that set has have its current before after used should from with when'.split(' '));
export function words(text, expand = true) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !stop.has(word)).map((word) => expand ? aliases[word] ?? word : word));
}
const shared = (a, b) => [...a].filter((token) => b.has(token));

// "retryLimit" also reads as "retry Limit". Names such as "GitHub" are left alone.
const identifiers = (text) => text.replace(/\b\p{Ll}+(?:\p{Lu}[\p{Ll}\p{N}]*)+\b/gu,
  (name) => `${name} ${name.replace(/(?=\p{Lu})/gu, ' ')}`);

const environmentPatterns = [
  ['production', /\b(?:prod|production|live environment|in live)\b/],
  ['staging', /\bstaging\b(?!\s+(?:area|bay|lane)\b)/],
  ['development', /\b(?:dev|development)\b/],
  ['test', /\b(?:qa|uat|test environment|in test)\b/],
  ['sandbox', /\bsandbox\b/],
  ['preproduction', /\bpreproduction\b/],
  ['nonproduction', /\bnonproduction\b/],
];

// The deployment environments a piece of text names.
function environments(text) {
  const plain = identifiers(text).toLowerCase().replaceAll('_', ' ')
    .replace(/\b(non|pre)[- ]?prod(?:uction)?\b/g, '$1production');
  return environmentPatterns.filter(([, pattern]) => pattern.test(plain)).map(([name]) => name);
}

// Evidence naming only other environments does not answer a question about one.
function otherEnvironment(wanted, named) {
  if (!wanted.length || !named.length) return false;
  const allowed = new Set(wanted);
  if (allowed.has('nonproduction')) ['staging', 'development', 'test', 'sandbox', 'preproduction'].forEach((name) => allowed.add(name));
  return !named.some((name) => allowed.has(name));
}

const hasValue = (text) => /(?<![\p{L}\p{N}_-])\p{N}|\b(?:zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty)\b/iu.test(text);

function discover(state, issue, candidate) {
  if (!issue.project || !candidate.project || issue.project.toLowerCase() === candidate.project.toLowerCase()) return;
  const issueVersion = activeVersion(issue);
  const incidentVersion = activeVersion(candidate);
  const issueWords = words(issueVersion.text);
  const best = passages(incidentVersion).map((entry) => ({
    ...entry, overlap: shared(issueWords, words(entry.quote)),
  })).sort((a, b) => b.overlap.length - a.overlap.length)[0];
  if (!best || best.overlap.length < 3) return;
  if (state.discoveries.some((item) => item.issueVersion === issueVersion.id && item.incidentVersion === incidentVersion.id)) return;
  if (state.discoveries.length >= 200) state.discoveries.pop();
  const solution = passages(incidentVersion).find((entry) => /\b(resolution|resolved|mitigation|mitigated|fixed|solution|workaround)\b/i.test(entry.quote));
  state.discoveries.unshift({ id: randomUUID(), issue: issue.id, incident: candidate.id, issueVersion: issueVersion.id,
    incidentVersion: incidentVersion.id, evidence: best, solution, at: now(), feedback: null });
}
function refreshRadar(state, source) {
  if (source.kind === 'issue') state.sources.filter((item) => item.kind === 'incident' && activeVersion(item)).forEach((item) => discover(state, source, item));
  if (source.kind === 'incident') state.sources.filter((item) => item.kind === 'issue' && activeVersion(item)).forEach((item) => discover(state, item, source));
}

// The header every ruling carries (court/memory.js), so a pasted copy is still model text.
const isCourtText = (text) => /court record for "[^\n]{1,200}"\. outcome: /i.test(text);

export function ingest(state, actor, input) {
  const content = field(input.text, 48_000, 'source text');
  const origin = field(input.origin ?? 'Pasted text', 180, 'origin');
  requireValue(state.sources.reduce((size, source) => size + source.versions.reduce((total, entry) => total + entry.text.length, 0), content.length) <= 2_000_000, 409, 'This workspace reached its source text limit.');
  if (input.sourceId) {
    const source = getSource(state, input.sourceId);
    requireValue(source, 404, 'Source does not exist.');
    // A recorded ruling keeps its provenance by never gaining a human-written version.
    requireValue(!source.generated, 409, 'Court records cannot be edited. Reopen the case instead.');
    requireValue(source.versions.length < 20, 409, 'This source reached its version limit.');
    const before = activeVersion(source);
    if (before?.hash === hash(content)) return { source, duplicate: true };
    requireValue(!isCourtText(content), 409, 'This text is a Court record. Cite the original record instead of copying it.');
    const pending = state.changes.find((change) => change.sourceId === source.id && change.status === 'review required');
    if (pending && source.versions.find((entry) => entry.id === pending.proposed)?.hash === hash(content)) return { source, change: pending, duplicate: true };
    requireValue(!pending, 409, 'Resolve this source’s open Memory PR before proposing another version.');
    const after = version(content, source, actor, origin);
    const delta = diff(before, after);
    const change = { id: randomUUID(), sourceId: source.id, base: before.id, proposed: after.id, delta,
      affected: delta.kind === 'formatting' ? [] : impact(state, source.id), status: 'review required', at: now(), by: actor.id };
    source.versions.push(after);
    state.changes.unshift(change);
    audit(state, actor, 'Source version proposed', { sourceId: source.id, changeId: change.id, before: before.hash, after: after.hash });
    return { source, change };
  }

  requireValue(state.sources.length < 100, 409, 'This workspace reached its source limit.');
  const title = field(input.title, 140, 'title');
  const kind = input.kind;
  requireValue(kinds.includes(kind), 400, 'Select a source type.');
  const project = field(input.project ?? '', 100, 'project', false);
  const dependencies = input.dependencies ?? [];
  requireValue(Array.isArray(dependencies) && dependencies.length <= 12 &&
    dependencies.every((id) => typeof id === 'string' && getSource(state, id)?.current), 400, 'Choose existing evidence dependencies.');
  const existing = state.sources.find((source) => source.title === title && source.project === project && source.kind === kind);
  if (existing && activeVersion(existing)?.hash === hash(content)) return { source: existing, duplicate: true };
  requireValue(!existing, 409, 'This source already exists. Add a new version from the Library.');
  const source = { id: randomUUID(), title, kind, project, dependencies: [...new Set(dependencies)], versions: [], status: 'active' };
  source.versions.push(version(content, source, actor, origin));
  source.current = source.versions[0].id;
  if (isCourtText(content)) Object.assign(source, { generated: 'court' });
  if (source.generated) source.versions[0].generated = source.generated;
  state.sources.push(source);
  refreshRadar(state, source);
  audit(state, actor, 'Source added', { sourceId: source.id, after: source.versions[0].hash });
  return { source };
}

// Call only while holding the workspace write lock: role, base, impact and
// timestamps are all evaluated against the locked state.
export function review(state, actor, id, input) {
  requireValue(actor?.id && actor.role === 'reviewer', 403, 'A human reviewer must decide this Memory PR.');
  const change = state.changes.find((entry) => entry.id === id);
  requireValue(change, 404, 'Memory PR does not exist.');
  const outcome = input.outcome;
  requireValue(['approved', 'rejected'].includes(outcome), 400, 'Select approve or reject.');
  if (change.status === outcome && change.reviewedBy === actor.id) return change;
  requireValue(change.status === 'review required', 409, 'This Memory PR is already closed.');
  const root = getSource(state, change.sourceId);
  const base = root?.versions.find((entry) => entry.id === change.base);
  const proposed = root?.versions.find((entry) => entry.id === change.proposed);
  requireValue(base && proposed && Number.isFinite(Date.parse(change.at)), 409, 'This Memory PR is incomplete and cannot be decided.');
  requireValue(outcome !== 'approved' || (change.by !== actor.id && proposed.by !== actor.id), 403,
    'You proposed this change. A different reviewer must approve it.');
  const note = field(input.note, 3000, 'review note');
  if (outcome === 'approved') {
    requireValue(root.current === change.base, 409, 'The source has changed since this review was opened.');
    // Records written before delta.kind existed stay material if they listed a delta.
    const material = diff(base, proposed).kind !== 'formatting' || (!change.delta.kind && change.delta.added.length + change.delta.removed.length > 0);
    const currentImpact = material ? impact(state, root.id) : [];
    const unchanged = currentImpact.length === change.affected.length && currentImpact.every((hit, index) => {
      const original = change.affected[index];
      return hit.sourceId === original.sourceId && hit.base === original.base && hit.baseStatus === original.baseStatus && hit.path.join('/') === original.path.join('/');
    });
    requireValue(unchanged, 409, 'Dependencies changed. Reject and submit the version again to review the new impact.');
    const operations = change.affected.map((hit) => {
      const source = getSource(state, hit.sourceId);
      const action = input.actions?.[source.id];
      requireValue(action && dispositions.includes(action.status), 400, `Choose a disposition for ${source.title}.`);
      requireValue(!source.generated || action.status !== 'updated', 400, `${source.title} is a Court record and cannot be rewritten. Choose another disposition.`);
      const text = action.status === 'updated' ? field(action.text, 48_000, `revised guidance for ${source.title}`) : null;
      requireValue(!text || source.versions.length < 20, 409, `${source.title} reached its version limit.`);
      requireValue(!text || text !== activeVersion(source).text, 400, `Enter revised guidance for ${source.title}.`);
      const pending = state.changes.find((entry) => entry.sourceId === source.id && entry.status === 'review required');
      requireValue(!pending, 409, `${source.title} has a separate Memory PR. Resolve it first.`);
      return { source, hit, status: action.status, text };
    });
    const storedText = state.sources.reduce((size, source) => size + source.versions.reduce((total, entry) => total + entry.text.length, 0), 0);
    requireValue(storedText + operations.reduce((total, entry) => total + (entry.text?.length ?? 0), 0) <= 2_000_000, 409, 'This workspace reached its source text limit.');
    root.current = proposed.id;
    root.status = 'active';
    refreshRadar(state, root);
    for (const { source, hit, status, text } of operations) {
      const before = activeVersion(source);
      if (text) {
        const revised = version(text, source, actor, `Memory PR ${id}`);
        source.versions.push(revised);
        source.current = revised.id;
        refreshRadar(state, source);
        hit.appliedVersion = revised.id;
      }
      source.status = status;
      hit.status = status;
      audit(state, actor, 'Dependency revalidated', { sourceId: source.id, changeId: id, status, before: before.hash, after: activeVersion(source).hash });
    }
  }
  change.status = outcome;
  change.note = note;
  change.reviewedBy = actor.id;
  // Clocks differ between instances; a decision never predates its proposal.
  change.reviewedAt = new Date(Math.max(Date.now(), Date.parse(change.at))).toISOString();
  audit(state, actor, `Memory PR ${outcome}`, { sourceId: root.id, changeId: id, before: base.hash, after: proposed.hash });
  return change;
}

export function feedback(state, actor, id, value) {
  const discovery = state.discoveries.find((entry) => entry.id === id);
  requireValue(discovery, 404, 'Discovery does not exist.');
  requireValue(['useful', 'dismissed'].includes(value), 400, 'Select a feedback option.');
  if (discovery.feedback === value) return discovery;
  requireValue(!discovery.feedback, 409, 'Feedback for this discovery is already recorded.');
  discovery.feedback = value;
  audit(state, actor, 'Radar feedback', { discoveryId: id, value });
  return discovery;
}

export function findEvidence(state, query, { followup = '', history = false, baseline = false, limit = 6, includeRejected = true, matchEnvironment = !baseline } = {}) {
  const queryWords = words(query, !baseline);
  const contextWords = words(followup, !baseline);
  const candidates = [];
  const dictionary = new Map();
  for (const source of state.sources) {
    const hidden = ['superseded', 'disputed', 'no longer applicable'].includes(source.status);
    const versions = history ? source.versions : source.versions.filter((entry) => entry.id === source.current && !hidden);
    for (const entry of versions) {
      if (!includeRejected && versionStatus(state, source, entry) === 'rejected') continue;
      const parts = segments(entry.text);
      let scoped = { paragraph: -1, named: [] };
      parts.forEach(({ paragraph, heading, ...passage }, index) => {
        const body = words(baseline ? passage.quote : identifiers(passage.quote), !baseline);
        const title = words(source.title, !baseline);
        const terms = new Set([...body, ...title]);
        terms.forEach((term) => dictionary.set(term, (dictionary.get(term) ?? 0) + 1));
        // A sentence without an environment of its own takes the one set earlier
        // in its paragraph, then by its heading, then by the source title.
        let named = environments(passage.quote);
        if (!named.length && scoped.paragraph === paragraph) named = scoped.named;
        scoped = { paragraph, named };
        if (!named.length) named = environments(heading);
        if (!named.length) named = environments(source.title);
        const next = parts[index + 1]?.paragraph === paragraph ? parts[index + 1] : undefined;
        candidates.push({ source, entry, passage, body, title, terms, named, next });
      });
    }
  }
  // A follow-up must still be about something: a word the records use, or only a pronoun
  // ("what about it?"). Unrecognised text never borrows the previous question's evidence.
  const pointing = /\b(it|that|they|those|them|earlier|previously|instead)\b/i.test(query);
  const recognised = [...queryWords].some((word) => dictionary.has(word)) || environments(query).length > 0;
  const followupMode = !baseline && contextWords.size && (queryWords.size < 3 || pointing)
    && (recognised || (pointing && queryWords.size === 0));
  const weight = (word) => Math.log(1 + candidates.length / (dictionary.get(word) ?? 1));
  const covered = new Set();
  let wanted = matchEnvironment ? environments(query) : [];
  if (matchEnvironment && !wanted.length && followupMode) wanted = environments(followup);
  const ranked = candidates.flatMap(({ source, entry, passage, body, title, terms, named, next }) => {
    if (otherEnvironment(wanted, named)) return [];
    const overlap = shared(queryWords, terms);
    const context = followupMode ? shared(contextWords, terms) : [];
    if (!overlap.length && !context.length) return [];
    if (!baseline && queryWords.size > 2 && overlap.length < 2 && !context.length) return [];
    const score = baseline ? overlap.length : overlap.reduce((sum, word) => sum + weight(word) * (body.has(word) ? 1 : 0.6) * (title.has(word) ? 1.2 : 1), 0)
      + context.reduce((sum, word) => sum + weight(word) * 0.35, 0);
    // "Requests are retried. The limit is 7." keeps the sentence holding the value.
    // The match itself is unchanged: only an accepted passage is extended.
    let { end } = passage;
    // A sentence matched only through its source title is not extended.
    if (!baseline && next && next.end - passage.start <= 560 && shared(queryWords, body).length && !hasValue(passage.quote) && hasValue(next.quote)
      && shared(queryWords, words(identifiers(next.quote))).length && !otherEnvironment(wanted, environments(next.quote))) {
      end = next.end;
      covered.add(`${entry.id}:${next.start}`);
    }
    const underReview = state.changes.some((change) => change.status === 'review required' && (change.sourceId === source.id || change.affected.some((hit) => hit.sourceId === source.id)));
    const lifecycle = versionStatus(state, source, entry);
    return [{ sourceId: source.id, title: source.title, kind: source.kind, number: entry.number, versionId: entry.id,
      current: lifecycle === 'current', versionStatus: lifecycle,
      underReview, score, start: passage.start, end, quote: entry.text.slice(passage.start, end),
      ...(source.generated && { generated: source.generated, court: source.court }) }];
  }).sort((a, b) => b.score - a.score);
  // An extended passage and the sentence inside it are one piece of evidence.
  const distinct = ranked.filter((item) => !covered.has(`${item.versionId}:${item.start}`));
  // Court records sit alongside recorded knowledge: at most two, and never ahead of the best recorded passage.
  const recorded = distinct.filter((item) => !item.generated);
  const rulings = distinct.filter((item) => item.generated).slice(0, 2);
  const chosen = (recorded.length && rulings.length
    ? [recorded[0], rulings[0], ...recorded.slice(1, 3), ...rulings.slice(1), ...recorded.slice(3)]
    : recorded.length ? recorded : rulings).slice(0, limit);
  return chosen.map((entry, index) => ({ ...entry, id: index + 1 }));
}

export const demoReviewer = { id: 'Demo reviewer', role: 'reviewer' };
export const demoContributor = { id: 'Demo contributor', role: 'contributor' };
export const demoChangeText = 'Production retry limit is now two. This limit applies to failed deployment requests.';
export function demo() {
  const state = empty();
  const author = { id: 'Platform engineering', role: 'contributor' };
  const add = (title, kind, project, text, dependencies = []) => ingest(state, author, { title, kind, project, text, dependencies, origin: 'Synthetic demo fixture' }).source.id;
  const policy = add('Production retry policy', 'policy', 'Platform', 'Production retry limit is five. This limit applies to failed deployment requests.');
  const decision = add('Decision A · Deployment retries', 'decision', 'Platform', 'Decision A uses a retry limit of five. Rationale: transient service errors can clear without manual intervention. Alternatives: manual retry or a circuit breaker.', [policy]);
  const runbook = add('Runbook B · Deployment recovery', 'runbook', 'Operations', 'Runbook B instructs engineers to use five retries. Escalate a persistent failure to Platform Engineering.', [policy]);
  add('Project C · Rollout recommendation', 'project', 'Gateway', 'Project C recommends five retries for deployment. The recommendation follows Decision A.', [decision, runbook]);
  add('Alpha · Identity incident review', 'incident', 'Alpha', 'Authentication timeouts occurred during token refresh when every worker requested renewal simultaneously. Resolution: serialize token refresh with a single-flight lock and cache the refreshed token. This applies when workers share a token issuer and expiry window.');
  add('Beta · Session renewal stalls', 'issue', 'Beta', 'Concurrent credential renewal stalls when many workers renew together. Beta is investigating synchronized expiry windows.');
  add('Data retention standard', 'policy', 'Governance', 'Audit records are retained for ninety days. Cold exports are retained for one year.');
  return state;
}
