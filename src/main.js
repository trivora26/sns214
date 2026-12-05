import './style.css';
import { renderPrism, packageFields } from './prism-ui.js';
import benchmark from '../bench/results/summary.json';
import { icon, esc, cap, status, tag, dept, deptName, time, notice, empty, inspector } from './ui.js';

const overviewLink = ['overview', 'Overview', 'layout-dashboard'];
const navGroups = [
  ['Memory', [
    ['library', 'Knowledge Library', 'database'], ['ask', 'Ask Nexus', 'search'],
    ['decisions', 'Decision DNA', 'git-branch'], ['timeline', 'Knowledge Timeline', 'history'],
  ]],
  ['Intelligence', [
    ['radar', 'ECHO Radar', 'radar'], ['ci', 'Knowledge CI', 'workflow'], ['preflight', 'Decision Preflight', 'shield-check'],
  ]],
  ['Governance', [['reviews', 'Memory PR', 'git-pull-request']]],
];
const prismLink = ['prism', 'Privacy Control Center', 'shield-check'];
const visibleGroups = () => navGroups.map(([label, entries]) =>
  [label, label === 'Governance' && state?.prism ? [...entries, prismLink] : entries]);
const visibleNav = () => [overviewLink, ...visibleGroups().flatMap(([, entries]) => entries)];
const deliveryPurpose = 'delivery-planning';
const root = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
let state;
let token = sessionStorage.getItem('nexus_access') ?? '';
let response;
let brief;
let proposal = '';
let question = '';
let selectedChange;
let mobileOpen = false;
let askedReleased = false;
let sidebarCollapsed = false;
let prismView;
let session = new AbortController();
let evidenceRequests = new AbortController();
let releaseRefresh;
let prismRead = 0;
const selectedPage = () => visibleNav().some(([id]) => id === location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const source = (id) => state.sources.find((entry) => entry.id === id);
const version = (item, id = item?.current) => item?.versions.find((entry) => entry.id === id);
const pending = () => state.changes.filter((entry) => entry.status === 'review required');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const canWrite = () => !(state.prism && state.role === 'reader');
const button = (label, action, glyph, css = '') => `<button class="button ${css}" data-action="${action}">${glyph ? icon(glyph) : ''}${esc(label)}</button>`;
const link = (label, page, css = '') => `<a class="button ${css}" href="#${page}">${esc(label)} ${icon('arrow-right')}</a>`;
const kindIcon = (kind) => ({ policy: 'shield-check', decision: 'git-branch', runbook: 'book-open', project: 'network', incident: 'activity', issue: 'activity' }[kind] ?? 'file-text');
const ROLE_LABELS = { reviewer: 'Reviewer', contributor: 'Contributor', reader: 'Reader, read only' };
const workspaceLabel = () => state.demo ? 'Synthetic demo workspace' : state.session ? 'Synthetic preview workspace' : 'Private workspace';

function invalidateEvidence() {
  evidenceRequests.abort();
  evidenceRequests = new AbortController();
  response = brief = undefined;
  question = proposal = '';
}

function switchIdentity(next) {
  session.abort();
  session = new AbortController();
  invalidateEvidence();
  clearInterval(releaseRefresh);
  prismRead += 1;
  prismView = undefined;
  token = next;
  if (token) sessionStorage.setItem('nexus_access', token);
  else sessionStorage.removeItem('nexus_access');
  state = selectedChange = undefined;
  mobileOpen = false;
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
  clearTimeout(notify.timer);
  toast.textContent = '';
  toast.className = '';
  root.replaceChildren();
}

// The synthetic PRISM preview offers fixed identities. The server alone decides
// what each one may do; these cards only name the choice.
const demoRoles = [
  ['buyer', 'Procurement Buyer', 'Procurement', 'package-plus', 'Add private sources and propose delivery releases. Cannot approve them.'],
  ['reviewer', 'Independent Reviewer', 'Procurement', 'shield-check', 'Inspect evidence, then approve, reject or revoke proposed releases.'],
  ['planner', 'Production Planner', 'Production', 'factory', 'Read approved delivery packages. Procurement sources stay private.'],
];
let unconfirmedSignOut = '';

function showRoles(message = '', busy = '') {
  document.title = 'Choose an identity · Neural Nexus';
  root.innerHTML = `<main id="main" tabindex="-1" class="role-login" aria-busy="${Boolean(busy)}">
    <header><span class="brand-mark">${icon('network')}</span><h1>NEURAL NEXUS</h1><p>Choose a synthetic demo identity. This is not single sign-on.</p></header>
    <p class="role-status" role="status">${busy === 'signout' ? 'Signing out…' : busy ? 'Opening workspace…' : ''}</p>
    <p class="form-error" role="alert">${esc(message)}</p>
    ${unconfirmedSignOut && !busy ? `<div class="row-actions">${button('Retry sign-out', 'retry-signout', 'x')}</div>` : ''}
    <ul class="role-list">${demoRoles.map(([key, name, department, glyph, description]) => `<li class="role-row">
      <span class="role-glyph">${icon(glyph)}</span>
      <div class="role-text"><h2>${esc(name)}</h2>${dept(department.toLowerCase())}<p>${esc(description)}</p></div>
      <button class="button primary" data-action="signin:${key}" aria-label="Continue as ${esc(name)}" ${busy ? 'disabled' : ''}>${busy === key ? 'Opening…' : 'Continue'} ${icon('arrow-right')}</button>
    </li>`).join('')}</ul>
    <p class="hint">Synthetic demonstration. Anyone with this link can choose any identity, so enter no real data. These separate demo identities do not show that two different people took part.</p>
  </main>`;
}

async function signIn(key) {
  switchIdentity('');
  const identity = session;
  showRoles('', key);
  try {
    const { session: sessionId } = await api('session', { method: 'POST', body: { identity: key }, identity });
    unconfirmedSignOut = '';
    window.history.replaceState(null, '', '#prism');
    await load(identity, sessionId);
  } catch (error) {
    if (!identity.signal.aborted) showRoles(error.message);
  }
}

async function endSession(sessionId) {
  const identity = session;
  showRoles('', 'signout');
  try {
    await api('session', { method: 'DELETE', identity, sessionId });
    unconfirmedSignOut = '';
    showRoles();
  } catch {
    if (identity.signal.aborted) return;
    unconfirmedSignOut = sessionId;
    showRoles('Sign-out was not confirmed by the server. Retry before leaving this device.');
  }
}

function signOut() {
  const sessionId = state?.session;
  switchIdentity('');
  return sessionId ? endSession(sessionId) : showSignIn();
}

function showSignIn(message = '') {
  document.title = 'Sign in · Neural Nexus';
  root.innerHTML = `<main id="main" tabindex="-1" class="login"><div class="panel"><div class="brand-mark">${icon('network')}</div><h1>Neural Nexus</h1><p>Enter your workspace access token to continue.</p>
    <form data-form="login"><label>Access token<input type="password" name="token" required autocomplete="off"></label><button class="button primary">Open workspace</button><p class="form-error" role="alert">${esc(message)}</p></form></div></main>`;
}

async function api(path, options = {}) {
  const { body, method = 'GET', identity = session, signal = identity.signal, sessionId = state?.session } = options;
  identity.signal.throwIfAborted();
  signal.throwIfAborted();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method !== 'GET') headers['X-Nexus-Request'] = '1';
  if (sessionId) headers['X-Nexus-Session'] = sessionId;
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const result = await fetch(`api/${path}`, {
    method, headers, cache: 'no-store', signal,
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  identity.signal.throwIfAborted();
  signal.throwIfAborted();
  if (result.status === 401) {
    const rejected = await result.json().catch(() => null);
    identity.signal.throwIfAborted();
    const roles = rejected?.login === 'roles';
    const message = roles ? (state ? rejected.error : '') : (token ? 'Access token rejected or expired.' : '');
    switchIdentity('');
    if (roles) showRoles(message);
    else showSignIn(message);
    identity.signal.throwIfAborted();
  }
  const data = await result.json().catch(() => null);
  identity.signal.throwIfAborted();
  signal.throwIfAborted();
  if (!result.ok || !data) {
    const fallback = result.status === 429 ? 'Too many requests. Please retry shortly.' : 'Request failed.';
    throw Object.assign(new Error(data?.error ?? fallback), { status: result.status });
  }
  return data;
}

function notify(message, bad = false) {
  toast.textContent = bad ? `Error: ${message}` : message;
  toast.className = bad ? 'visible bad' : 'visible';
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.className = '', bad ? 10000 : 4500);
}

async function load(identity = session, sessionId) {
  try {
    const updated = await api('state', { identity, ...(sessionId && { sessionId }) });
    identity.signal.throwIfAborted();
    state = updated;
    clearInterval(releaseRefresh);
    if (state.prism) releaseRefresh = setInterval(refreshVisibleReleases, 15_000);
    render();
    return true;
  } catch (error) {
    if (identity.signal.aborted) return false;
    state = undefined;
    root.innerHTML = `<main id="main" tabindex="-1" class="login"><div class="panel"><h1>Workspace unavailable</h1><p>${esc(error.message)}</p>${button('Retry', 'reload', 'arrow-right')}</div></main>`;
    return false;
  }
}

function heading(title, subtitle, action = '') {
  return `<div class="page-heading"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${action}</div>`;
}

function radarCard(item, compact = false) {
  const incident = source(item.incident);
  const issue = source(item.issue);
  const issueVersion = issue && version(issue, item.issueVersion);
  const incidentVersion = incident && version(incident, item.incidentVersion);
  if (!issue || !incident || !issueVersion || !incidentVersion) {
    return notice('warning', 'Incomplete match', 'A source behind this match is not available.');
  }
  const solution = item.solution
    ? `<blockquote>${esc(item.solution.quote)}</blockquote>`
    : '<p>The incident has no extracted resolution.</p>';
  if (compact) {
    return `<article class="radar">
      <h3>${esc(issue.title)}</h3>
      <p class="meta">Possible relationship with ${esc(incident.title)}. Not a verified root cause.</p>
      ${solution}
      ${button('View incident evidence', `evidence:${incident.id}:${item.incidentVersion}`, 'book-open', 'quiet')}
    </article>`;
  }
  const conditions = incidentVersion.text.match(/(?:This applies when|Applies when|Conditions:|Requires)[^.?!\n]*[.?!]?/i)?.[0];
  const issueText = issueVersion.text.slice(0, 320) + (issueVersion.text.length > 320 ? '…' : '');
  return `<article class="radar">
    <h2>${esc(issue.title)}</h2>
    <p class="meta">${esc(incident.project)} → ${esc(issue.project)} · Found ${time(item.at)}</p>
    ${notice('info', 'Possible relationship, not a verified root cause', 'Matched on terms shared between records from two projects.')}
    <div class="compare">
      <section><h3>Current issue</h3><p class="meta">${esc(issue.project || 'No project')}</p>
        <blockquote>${esc(issueText)}</blockquote>
        ${button('View issue evidence', `evidence:${issue.id}:${item.issueVersion}`, 'book-open', 'quiet')}</section>
      <section><h3>Historical incident</h3><p class="meta">${esc(incident.title)}</p>
        <blockquote>${esc(item.evidence.quote)}</blockquote>
        ${button('View incident evidence', `evidence:${incident.id}:${item.incidentVersion}:${item.evidence.start ?? ''}:${item.evidence.end ?? ''}`, 'book-open', 'quiet')}</section>
    </div>
    <dl class="facts">
      <div><dt>Similarities</dt><dd>Shared terms: ${esc(item.evidence.overlap.join(', '))}.</dd></div>
      <div><dt>Differences</dt><dd>Different projects (${esc(incident.project)} and ${esc(issue.project)}). Causes and operating conditions are not compared automatically.</dd></div>
      <div><dt>Resolution recorded then</dt><dd>${solution}</dd></div>
      <div><dt>Conditions to check</dt><dd>${conditions ? esc(conditions) : 'No condition statement was detected. Check the incident before relying on it.'}</dd></div>
    </dl>
    ${item.feedback ? status(item.feedback) : canWrite()
      ? `<div class="row-actions">${button('Useful', `radar:${item.id}:useful`, 'check')}${button('Not useful', `radar:${item.id}:dismissed`, 'x')}</div><p class="hint">Feedback is recorded once and cannot be changed.</p>`
      : '<p class="hint">Recording feedback needs write access.</p>'}
  </article>`;
}

const eventCategory = (action) => action.startsWith('Disclosure') ? 'sharing' : action.startsWith('Radar') ? 'radar' : action.startsWith('Source') ? 'source' : 'review';
const EVENT_GLYPH = { source: 'file-text', review: 'git-pull-request', radar: 'radar', sharing: 'share-2' };
const eventSubject = (event) => source(event.sourceId)?.title
  ?? source(state.discoveries.find((discovery) => discovery.id === event.discoveryId)?.issue)?.title ?? 'Record not available';

function eventRow(event, detailed = false) {
  const category = eventCategory(event.action);
  const subject = eventSubject(event);
  const marked = [
    event.status ? `<span class="meta">Marked ${esc(event.status)}</span>` : '',
    event.value ? `<span class="meta">Marked ${event.value === 'useful' ? 'useful' : 'not useful'}</span>` : '',
  ].join('');
  const technical = detailed && (event.before || event.after || event.disclosureId)
    ? inspector([['Event ID', event.id], ['Before SHA-256', event.before], ['After SHA-256', event.after], ['Disclosure ID', event.disclosureId]])
    : '';
  return `<li class="event" data-row data-category="${category}" data-record="${esc(subject)}" data-person="${esc(event.actor)}">
    ${icon(EVENT_GLYPH[category])}
    <div class="list-main"><strong>${esc(event.action)}</strong><p class="meta">${esc(subject)} · ${esc(event.actor)} · ${time(event.at)}</p>${marked}</div>
    ${event.changeId ? button('View', `change:${event.changeId}`, 'chevron-right', 'quiet') : ''}
    ${technical}
  </li>`;
}

function evaluationCard() {
  return `<details class="inspector"><summary>Retrieval evaluation (synthetic benchmark)</summary><div>
    <p>${benchmark.questions} authored queries over ${benchmark.documents} synthetic documents.</p>
    ${benchmark.systems.map((row) => `<p>${row.system === 'keyword' ? 'Keyword baseline' : 'Contextual retrieval'}: ${(row.recallAt5 * 100).toFixed(1)}% recall at 5</p>`).join('')}
    <p>Recall is the share of labelled evidence found in the first five excerpts.</p>
  </div></details>`;
}

function overview() {
  const open = pending();
  const newest = state.changes.slice(0, 4);
  const activeDiscoveries = state.discoveries.filter((item) => item.feedback !== 'dismissed');
  const policy = state.sources.find((item) => item.kind === 'policy' && item.title === 'Production retry policy');
  const latest = state.changes.find((item) => item.sourceId === policy?.id);
  const simulation = state.demo && (!latest || latest.status === 'rejected');
  return `${heading('Intelligence overview', 'What needs your attention, what changed, and what was discovered.')}
  <div class="page">
    <section class="panel ${open.length ? 'attention' : ''}">
      <h2>Needs your attention</h2>
      ${open.length
        ? `<ul class="list">${open.slice(0, 4).map((change, index) => `<li class="list-row">
            <div class="list-main"><strong>${esc(source(change.sourceId)?.title ?? 'Unavailable record')}</strong><p class="meta">${esc(`${plural(change.affected.length, 'linked record')}. ${state.role !== 'reviewer' ? 'Waiting for a reviewer.' : change.by === state.actor ? 'You proposed this, so another reviewer must approve it.' : 'Waiting for your decision.'}`)}</p></div>
            ${status(change.status)}${button('Inspect impact', `change:${change.id}`, 'arrow-right', index === 0 ? 'primary' : '')}
          </li>`).join('')}</ul>
          ${open.length > 4 ? `<p class="meta">${open.length - 4} more in Memory PR.</p>` : ''}`
        : `<p>No reviews are waiting.</p>
          <div class="row-actions">${simulation ? button('Simulate policy update', 'propose', 'git-branch', 'primary') : latest ? button('View change impact', `change:${latest.id}`, 'workflow', 'primary') : link('Open Knowledge Library', 'library', 'primary')}
          ${state.demo && latest ? button('Reset demo', 'reset', 'history', 'danger') : ''}</div>`}
      ${state.prism ? '<p class="hint">Release requests and delivery packages are in the sharing workspace. <a href="#prism">Open sharing</a></p>' : ''}
    </section>
    <section class="panel">
      <div class="section-head"><h2>What changed</h2>${link('Open Knowledge CI', 'ci', 'quiet')}</div>
      ${newest.length ? `<ul class="list">${newest.map((change) => `<li class="list-row">
        <div class="list-main"><strong>${esc(source(change.sourceId)?.title ?? 'Unavailable record')}</strong><p class="meta">${time(change.reviewedAt ?? change.at)}</p></div>
        ${status(change.status)}${button('View', `change:${change.id}`, 'chevron-right', 'quiet')}
      </li>`).join('')}</ul>` : '<p>No source versions have been proposed.</p>'}
      <h3>Recent activity</h3>
      ${state.events.length ? `<ol class="events">${state.events.slice(0, 4).map((event) => eventRow(event)).join('')}</ol>` : '<p>No activity recorded yet.</p>'}
      <p class="meta">${plural(state.sources.length, 'source')} in this workspace.</p>
      ${link('View timeline', 'timeline', 'quiet')}
    </section>
    <section class="panel">
      <h2>What was discovered</h2>
      ${activeDiscoveries.length ? radarCard(activeDiscoveries[0], true) : '<p>No cross-project matches yet.</p>'}
      ${link('Open Radar', 'radar', 'quiet')}
    </section>
    ${state.demo ? evaluationCard() : ''}
  </div>`;
}

function library(decisions = false) {
  const items = decisions ? state.sources.filter((item) => item.kind === 'decision') : state.sources;
  const rowStatus = (item) => pending().some((change) => change.affected.some((hit) => hit.sourceId === item.id) || change.sourceId === item.id) ? 'review required' : item.status;
  const distinct = (values) => [...new Set(values.filter(Boolean))];
  const title = decisions ? 'Decision DNA' : 'Knowledge Library';
  const subtitle = decisions ? 'Recorded decisions with their reasoning and links.' : 'Original evidence, its versions and what depends on it.';
  if (!items.length) {
    return `${heading(title, subtitle)}<div class="page">${canWrite()
      ? decisions ? empty('No decision records yet', 'Add a decision with its rationale and evidence.')
        : empty('No sources yet', 'Use Add source in the header to upload a document or paste text.')
      : empty('No sources in this vault', 'This account can read but not add sources.')}</div>`;
  }
  const kinds = distinct(items.map((item) => item.kind));
  const projects = distinct(items.map((item) => item.project));
  const statuses = distinct(items.map((item) => rowStatus(item)));
  return `${heading(title, subtitle)}
  <div class="page">
    <section class="panel">
      <div class="filters">
        <div class="field"><label for="filter-q">Find a source</label><input id="filter-q" type="search" data-filter="q"></div>
        ${decisions ? '' : `<div class="field"><label for="filter-kind">Filter by kind</label><select id="filter-kind" data-filter="kind"><option value="">All</option>${kinds.map((kind) => `<option value="${esc(kind)}">${esc(cap(kind))}</option>`).join('')}</select></div>`}
        <div class="field"><label for="filter-project">Filter by project</label><select id="filter-project" data-filter="project"><option value="">All</option>${projects.map((project) => `<option value="${esc(project)}">${esc(project)}</option>`).join('')}</select></div>
        <div class="field"><label for="filter-status">Filter by status</label><select id="filter-status" data-filter="status"><option value="">All</option>${statuses.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join('')}</select></div>
      </div>
      <p class="meta" role="status" data-count>Showing ${items.length} of ${items.length}</p>
      <div class="empty" data-none hidden><strong>No sources match these filters.</strong> <button class="button" data-action="clear-filters">Clear filters</button></div>
    </section>
    <section class="panel"><div class="source-list">${items.map((item) => {
      const statusValue = rowStatus(item);
      const usedBy = state.sources.filter((entry) => entry.dependencies.includes(item.id)).length;
      const first = item.versions[0];
      return `<article class="source-row" data-row data-q="${esc(item.title.toLowerCase())}" data-kind="${esc(item.kind)}" data-project="${esc(item.project ?? '')}" data-status="${esc(statusValue)}">
        <div class="source-body">
          <h2>${esc(item.title)}</h2>
          <p class="meta">${esc(cap(item.kind))} · ${esc(item.project || 'No project')} · ${plural(item.versions.length, 'version')} · Added ${time(first?.at)} by ${esc(first?.by ?? 'Unknown')}</p>
          <p class="meta">Depends on ${item.dependencies.length} · Used by ${usedBy}</p>
          <div class="row-actions">${status(statusValue)}${state.prism ? tag(`Private to ${deptName(state.department)}`, 'lock') : ''}</div>
          ${decisions ? `<blockquote>${esc(version(item)?.text ?? '')}</blockquote>` : ''}
        </div>
        <div class="row-actions">${button('Versions', `versions:${item.id}`, 'history')}${canWrite() ? button('New version', `ingest:${item.id}`, 'plus', 'quiet') : ''}</div>
      </article>`;
    }).join('')}</div></section>
  </div>`;
}

function highlight(text, from, to) {
  const start = Number(from), end = Number(to);
  if (!from || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > text.length) return esc(text);
  return `${esc(text.slice(0, start))}<mark>${esc(text.slice(start, end))}</mark>${esc(text.slice(end))}`;
}

function citationItem(entry) {
  const released = entry.scope === 'released';
  const kind = entry.kind && !released ? `<p class="meta">${esc(cap(entry.kind))}</p>` : '';
  const action = released ? `package:${entry.sourceId}` : `evidence:${entry.sourceId}:${entry.versionId}:${entry.start ?? ''}:${entry.end ?? ''}`;
  return `<article class="citation">${kind}<div class="row-actions">${released ? tag('Approved disclosure', 'share-2') : entry.number ? tag(`${entry.id ? `[${entry.id}] ` : ''}v${entry.number}`) : ''}${entry.underReview ? status('review required') : ''}${entry.current === false ? status(entry.versionStatus) : ''}</div>
  <blockquote>${esc(entry.quote)}</blockquote>${button(entry.title, action, 'book-open', 'quiet')}</article>`;
}

function askAnswer() {
  const cites = response.citations ?? [];
  if (response.mode === 'abstained') {
    return `<div class="notice notice-info">${icon('circle-help')}<div><strong>Not enough evidence</strong><p>${esc(response.answer ?? '')}</p></div></div>`;
  }
  if (response.answer) return `<p>${esc(response.answer)}</p>`;
  const uncertain = new Set();
  for (const entry of cites) if (entry.underReview) uncertain.add(`${entry.title} is under review. Check the open review before relying on it.`);
  for (const entry of cites) if (entry.current === false) uncertain.add(`${entry.title}, version ${entry.number}, is ${entry.versionStatus}, not the current version.`);
  if (cites.some((entry) => entry.scope === 'released')) uncertain.add('Approved packages hold only typed fields. The original sources stay with the releasing department.');
  uncertain.add('A quote can omit conditions. Open the source before you act.');
  const rows = [['Retrieval mode', response.mode], ['Model', response.model]];
  cites.forEach((entry, index) => {
    if (entry.scope === 'released') return;
    rows.push([`Passage ${index + 1}`, `${entry.sourceId} / ${entry.versionId} / ${entry.start}–${entry.end}`]);
  });
  return `<h3>What was found</h3><div class="citations">${cites.map(citationItem).join('')}</div>
  <h3>Why these passages</h3>
  <p>${response.mode === 'model-selected' ? `${esc(response.model)} chose these passages from the term matches. The wording is quoted from the sources.` : 'These passages share terms with your question. No model wrote an answer.'}</p>
  ${inspector(rows)}
  <h3>What is uncertain</h3><ul>${[...uncertain].map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`;
}

function askView() {
  return `${heading('Ask Nexus', 'Search recorded sources. Results are quoted evidence you can open.')}
  <div class="page">
    <section class="panel ask-panel"><form data-form="ask">
      <div class="field"><label for="question">Your question</label><textarea id="question" name="query" required maxlength="1000" placeholder="What is the current production retry limit?"></textarea></div>
      ${state.prism ? `<div class="field"><label for="ask-scope">Search scope</label><select id="ask-scope" name="scope"><option value="vault">My departmental vault</option><option value="released">Approved delivery packages</option></select></div><p class="hint">Approved packages cover delivery facts only. Historical versions apply to your vault.</p>` : ''}
      <div class="row-actions ask-controls"><label class="check"><input type="checkbox" name="history"> Include historical versions</label>${state.model ? `<label class="check"><input type="checkbox" name="model"> Use ${esc(state.model)}</label>` : ''}<button class="button primary">${icon('search')} Search evidence</button></div>
      <p class="meta" role="status" data-busy="Searching evidence…"></p>
    </form></section>
    ${response
      ? `<section class="panel answer"><h2>${esc(question)}</h2>${askAnswer()}
        <div class="row-actions">${askedReleased ? '' : '<p class="hint">A short follow-up question may also use this one.</p>'}<button class="button quiet" data-action="new-question">Start over</button></div></section>`
      : empty('No search yet', 'Ask about a decision, policy or past incident.')}
  </div>`;
}

function changePanel(change, isReview) {
  const item = source(change.sourceId);
  const before = version(item, change.base);
  const after = version(item, change.proposed);
  if (!item || !before || !after) return notice('warning', 'Incomplete record', 'This change refers to a source or version that is no longer available.');
  const delta = change.delta ?? { kind: 'content', removed: [], added: [] };
  const diffDescription = {
    formatting: 'The evidence was reformatted. No linked records require revalidation.',
    reordered: 'The order of the passages changed. Inspect both full versions and revalidate the linked records.',
    structural: 'The document structure changed. Inspect both full versions and revalidate the linked records.',
  }[delta.kind];
  const showDiff = (entries, itemVersion, label, glyph, cls) => {
    const first = entries[0];
    const suffix = first ? `:${first.start ?? ''}:${first.end ?? ''}` : '';
    return `<div class="diff-side ${cls}"><h3>${icon(glyph)}${label} · v${itemVersion.number}</h3>${entries.length ? entries.map((entry) => `<blockquote>${esc(entry.quote)}</blockquote>`).join('') : '<p>No sentence additions or removals.</p>'}${button('Open full source', `evidence:${item.id}:${itemVersion.id}${suffix}`, 'book-open', 'quiet')}</div>`;
  };
  const affected = change.affected ?? [];
  const incomplete = affected.some((hit) => hit.path.some((id) => !source(id)));
  const direct = affected.filter((hit) => hit.path.length === 2).length;
  const node = (hit, index) => {
    const hops = hit.path.length - 1;
    const target = source(hit.sourceId);
    if (!target) return `<li><details class="impact-node" data-hop="${Math.min(hops, 4)}" ${index === 0 ? 'open' : ''}><summary><span class="trace-title">Unavailable record</span></summary></details></li>`;
    return `<li><details class="impact-node" data-hop="${Math.min(hops, 4)}" ${index === 0 ? 'open' : ''}>
      <summary>${icon(kindIcon(target.kind))}<span class="trace-title">${esc(target.title)}</span>${tag(hops === 1 ? 'Direct link' : `${hops} links away`)}${change.status === 'rejected' ? '' : status(hit.status)}</summary>
      <div class="impact-body">
        <ol class="dependency-path" aria-label="Shortest recorded dependency path">${hit.path.map((id, hop) => {
          const node = source(id);
          if (!node) return '<li>Unavailable record</li>';
          const pinned = hop === 0 ? change.base : affected.find((entry) => entry.sourceId === id)?.base;
          return `<li>${hop ? icon('chevron-right') : ''}${button(node.title, `evidence:${id}:${pinned ?? node.current}`, kindIcon(node.kind), 'quiet')}</li>`;
        }).join('')}</ol>
        <p>${hit.path.length === 2 ? 'This record depends directly on the changed source.' : 'This record depends on a linked record downstream of the changed source.'}</p>
        ${version(target, hit.base) ? `<blockquote>${esc(version(target, hit.base).text)}</blockquote>` : ''}
        ${button('Open affected evidence', `evidence:${target.id}:${hit.base}`, 'book-open', 'quiet')}
        ${hit.appliedVersion ? button('Open revised version', `evidence:${target.id}:${hit.appliedVersion}`, 'book-open', 'quiet') : ''}
      </div>
    </details></li>`;
  };
  const depends = `<h3>What depends on it</h3>
    <p class="hint">Covers dependency links people recorded, one shortest path per record. Anything that relies on this source without a recorded link is not listed.</p>
    ${incomplete ? notice('warning', 'Analysis incomplete', 'Part of a stored path refers to a record that is no longer available.') : ''}
    ${affected.length
      ? `<p>${plural(affected.length, 'record')} linked: ${direct} directly, ${affected.length - direct} through another record.</p>
        <div class="impact-root">${icon('file-text')}${esc(item.title)}</div>
        <ol class="trace">${affected.map(node).join('')}</ol>`
      : delta.kind === 'formatting' ? '' : '<p>No recorded links point to this source.</p>'}`;
  const decision = change.reviewedBy
    ? `<div class="review-note">${status(change.status)}<p><strong>${esc(change.reviewedBy)}</strong> · ${time(change.reviewedAt)}</p><p>${esc(change.note)}</p></div>`
    : state.role !== 'reviewer'
      ? '<p>A workspace reviewer can resolve this request.</p>'
      : `<p>Approving makes v${after.number} current and records your decision for each affected record. Rejecting keeps v${before.number} current. Both versions are kept.</p>
        ${change.by === state.actor ? '<p>You proposed this change, so another reviewer must approve it. You can still reject it.</p>' : ''}
        ${button('Review Memory PR', `review:${change.id}`, 'git-pull-request', 'primary')}
        ${isReview ? '<p class="hint">To ask for changes, reject with a rationale. The proposer can then submit a new version.</p>' : ''}`;
  return `<section class="panel change-detail">
    <div class="section-head"><div><h2>${esc(item.title)}</h2><p class="meta">Proposed ${time(change.at)} by ${esc(change.by)}</p></div>${status(change.status)}</div>
    ${isReview ? decision : ''}
    <h3>What changed</h3>
    <div class="diff">${showDiff(delta.removed ?? [], before, 'Previous evidence', 'history', '')}${showDiff(delta.added ?? [], after, 'Proposed evidence', 'plus', 'diff-new')}</div>
    ${diffDescription ? `<p class="meta">${esc(diffDescription)}</p>` : ''}
    ${depends}
    ${isReview ? '' : decision}
    ${inspector([['Change ID', change.id], ['Base version ID', change.base], ['Proposed version ID', change.proposed], ['Base SHA-256', before.hash], ['Proposed SHA-256', after.hash], ['Change type', delta.kind]])}
  </section>`;
}

function changesView(isReview) {
  const entry = state.changes.find((change) => change.id === selectedChange) ?? state.changes[0];
  return `${heading(isReview ? 'Memory PR' : 'Knowledge CI', isReview ? 'Decide whether a proposed version becomes current.' : 'See what changed in a source and which records rely on it through recorded links.', state.demo && !pending().length ? button('Simulate policy update', 'propose', 'git-branch') : '')}
  <div class="page">${entry ? `<div class="change-layout">
    <aside class="panel change-list" aria-label="Source changes"><h2>${isReview ? 'Review queue' : 'Source changes'}</h2>${state.changes.map((change) => `<button class="change-pick" data-action="select:${change.id}" aria-current="${entry.id === change.id}"><strong>${esc(source(change.sourceId)?.title ?? 'Unavailable record')}</strong><span class="meta">${plural(change.affected?.length ?? 0, 'affected record')}</span>${status(change.status)}</button>`).join('')}</aside>
    ${changePanel(entry, isReview)}
  </div>` : canWrite() ? empty('No source changes yet', 'Add a new version to an existing source to start a review.') : empty('No source changes', 'Proposed versions in your department appear here.')}</div>`;
}

function preflight() {
  return `${heading('Decision Preflight', 'Gather related evidence and open reviews before you propose. This does not approve or reject anything.')}
  <div class="page">
    <section class="panel"><form data-form="preflight">
      <div class="field"><label for="proposed">Proposed decision</label><textarea id="proposed" name="proposed" required maxlength="1000" placeholder="Keep five retries for the next production rollout.">${esc(proposal)}</textarea></div>
      <div class="row-actions"><button class="button primary">${icon('shield-check')} Check proposal</button></div>
      <p class="meta" role="status" data-busy="Checking evidence…"></p>
    </form></section>
    ${brief ? `<section class="panel"><h2>Evidence briefing</h2>
      ${notice('info', 'Not an approval', 'This is a search of recorded evidence. Decisions stay with people.')}
      <h3>Open reviews</h3>
      ${brief.open.length ? `<div class="row-actions">${brief.open.map((item) => button(item.title, `change:${item.id}`, 'workflow')).join('')}</div>` : '<p>No open reviews matched the retrieved evidence.</p>'}
      <h3>Precedents and supporting evidence</h3>
      ${brief.evidence.length ? `<div class="citations">${brief.evidence.map(citationItem).join('')}</div>` : empty('No matching evidence', 'Nothing in this workspace matched the proposal. That does not mean the proposal is safe.')}
      <h3>Questions for reviewers</h3><p>Which cited conditions apply to this proposal? Are relevant records missing or under review?</p>
    </section>` : ''}
  </div>`;
}

function radarView() {
  return `${heading('ECHO Radar', 'Past incidents from another project that may relate to a current issue.')}
  <div class="page">
    <section class="panel">${state.discoveries.length ? state.discoveries.map((item) => radarCard(item)).join('') : empty('No matches yet', 'Matches appear when an incident and an issue from different projects share enough terms.')}</section>
    ${state.prism ? '<p class="hint">Matches against approved packages are in the sharing workspace. <a href="#prism">Open sharing</a></p>' : ''}
  </div>`;
}

const CATEGORY_LABELS = { source: 'Source changes', review: 'Reviews', radar: 'Radar feedback', sharing: 'Sharing' };

function timelineView() {
  const categories = [];
  for (const event of state.events) {
    const category = eventCategory(event.action);
    if (!categories.includes(category)) categories.push(category);
  }
  const records = [...new Set(state.events.map((event) => eventSubject(event)))];
  const people = [...new Set(state.events.map((event) => event.actor))];
  const groups = [];
  for (const event of state.events) {
    const key = new Date(event.at).toLocaleDateString(undefined, { dateStyle: 'long' });
    const group = groups.find((entry) => entry.key === key);
    if (group) group.events.push(event);
    else groups.push({ key, events: [event] });
  }
  return `${heading('Knowledge Timeline', 'Recorded activity, newest first.')}
  <div class="page">
    <p class="hint">Times show when Neural Nexus recorded each event. The data has no separate effective date.</p>
    ${state.events.length ? `<section class="panel">
      <div class="filters">
        <div class="field"><label for="filter-category">Filter by activity</label><select id="filter-category" data-filter="category"><option value="">All</option>${categories.map((category) => `<option value="${esc(category)}">${esc(CATEGORY_LABELS[category] ?? cap(category))}</option>`).join('')}</select></div>
        <div class="field"><label for="filter-record">Filter by record</label><select id="filter-record" data-filter="record"><option value="">All</option>${records.map((record) => `<option value="${esc(record)}">${esc(record)}</option>`).join('')}</select></div>
        <div class="field"><label for="filter-person">Filter by person</label><select id="filter-person" data-filter="person"><option value="">All</option>${people.map((person) => `<option value="${esc(person)}">${esc(person)}</option>`).join('')}</select></div>
      </div>
      <p class="meta" role="status" data-count>Showing ${state.events.length} of ${state.events.length}</p>
      <div class="empty" data-none hidden><strong>No events match these filters.</strong> <button class="button" data-action="clear-filters">Clear filters</button></div>
    </section>
    ${groups.map((group) => `<section class="panel day" data-group><h2>${esc(group.key)}</h2><ol class="events">${group.events.map((event) => eventRow(event, true)).join('')}</ol></section>`).join('')}` : empty('No recorded activity', 'Activity appears after sources are added or reviewed.')}
  </div>`;
}

function render() {
  if (!state) return;
  const page = selectedPage();
  const label = visibleNav().find(([id]) => id === page)[1];
  const groups = visibleGroups();
  const navLink = ([id, name, glyphEntry]) => `<a href="#${id}" ${id === page ? 'aria-current="page"' : ''} title="${name}">${icon(glyphEntry)}<span class="nav-text">${name}</span>${id === 'reviews' && pending().length ? `<small class="nav-count">${pending().length}<span class="visually-hidden"> open</span></small>` : ''}</a>`;
  document.title = `${label} · Neural Nexus`;
  const views = {
    overview, library: () => library(), ask: askView, decisions: () => library(true),
    radar: radarView, ci: () => changesView(false), reviews: () => changesView(true), preflight,
    prism: () => '<div id="prism-workspace"><p role="status">Loading departmental sharing…</p></div>',
    timeline: timelineView,
  };
  const whenOpen = icon('panel-left-close').replace('class="icon"', 'class="icon when-open"');
  const whenClosed = icon('panel-left-open').replace('class="icon"', 'class="icon when-closed"');
  root.innerHTML = `<div class="layout ${sidebarCollapsed ? 'collapsed' : ''}">
    <aside id="workspace-sidebar" class="sidebar ${mobileOpen ? 'mobile-open' : ''}">
      <button class="button quiet icon-only drawer-close" data-action="menu" aria-label="Close menu">${icon('x')}</button>
      <a href="#overview" class="brand"><span class="brand-mark">${icon('network')}</span><span class="brand-name">Neural Nexus<small>Living Organizational Memory</small></span></a>
      <nav aria-label="Workspace navigation">${navLink(overviewLink)}${groups.map(([name, entries]) => `<div class="nav-group" role="group" aria-label="${esc(name)}"><p class="nav-label">${esc(name)}</p>${entries.map(navLink).join('')}</div>`).join('')}</nav>
      <button class="button quiet sidebar-collapse" data-action="collapse" aria-controls="workspace-sidebar" aria-expanded="${!sidebarCollapsed}">${whenOpen}${whenClosed}<span class="nav-text">${sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span></button>
    </aside>
    ${mobileOpen ? '<button class="mobile-backdrop" data-action="menu" tabindex="-1" aria-label="Close menu"></button>' : ''}
    <div class="content">
      <header class="topbar">
        <button class="button mobile-menu" data-action="menu" aria-controls="workspace-sidebar" aria-expanded="${mobileOpen}">${icon('menu')}Menu</button>
        <div class="context"><span>${workspaceLabel()}</span>${state.department ? dept(state.department) : ''}</div>
        ${canWrite() ? button('Add source', page === 'decisions' ? 'ingest-decision' : 'ingest', 'plus', 'topbar-add') : ''}
        <div class="identity"><strong>${esc(state.identityTitle ?? state.actor)}</strong><span>${esc(ROLE_LABELS[state.role] ?? state.role)}</span></div>
        ${state.demo ? '' : `<button class="button quiet signout" data-action="logout">${icon('log-out')}<span>Sign out${state.session ? '<span class="signout-extra"> · switch identity</span>' : ''}</span></button>`}
      </header>
      <main id="main" tabindex="-1" ${mobileOpen ? 'inert' : ''}>${views[page]()}</main>
      <footer><span>Neural Nexus</span><span>TRIVORA · Project Echo</span></footer>
    </div>
  </div>`;
  if (page === 'prism') void loadPrism();
}

async function loadPrism(identity = session, refresh = false) {
  const target = document.querySelector('#prism-workspace');
  if (!target) return;
  const actor = { id: state.actor, department: state.department, role: state.role };
  const read = ++prismRead;
  try {
    const view = await api(`prism?purpose=${deliveryPurpose}`, { identity });
    if (!target.isConnected || read !== prismRead) return;
    prismView = view;
    const html = renderPrism({ actor, state: view });
    if (!refresh || !target.querySelector('[data-live-release]')) {
      target.innerHTML = html;
    } else {
      const template = document.createElement('template');
      template.innerHTML = html;
      for (const update of template.content.querySelectorAll('[data-live-release]')) {
        const current = target.querySelector(`[data-live-release="${update.dataset.liveRelease}"]`);
        // Keep keyboard focus when neither the release nor the recommendation changed.
        if (current && current.innerHTML !== update.innerHTML) current.replaceWith(update);
      }
    }
  } catch (error) {
    if (identity.signal.aborted || !target.isConnected || read !== prismRead) return;
    const live = refresh ? target.querySelectorAll('[data-live-release]') : [];
    if (live.length) {
      for (const section of live) section.innerHTML = `<p role="alert">Releases could not be refreshed. ${esc(error.message)}</p>`;
      return;
    }
    target.innerHTML = `<p role="alert">${esc(error.message)}</p><button class="button" data-action="refresh-prism">Retry</button>`;
  }
}

async function refreshVisibleReleases() {
  if (!state?.prism || document.hidden) return;
  if (selectedPage() === 'prism') void loadPrism(session, true);
  const current = response;
  const packageDialog = dialog.open && dialog.dataset.packageId;
  const ids = new Set((current?.citations ?? []).filter(({ scope }) => scope === 'released').map(({ sourceId }) => sourceId));
  if (packageDialog) ids.add(packageDialog);
  if (!ids.size) return;
  const identity = session;
  const unavailable = await Promise.all([...ids].map(async (id) => {
    try {
      await api(`prism/packages/${id}?purpose=${deliveryPurpose}`, { identity });
      return false;
    } catch {
      return true;
    }
  }));
  if (identity.signal.aborted || !unavailable.includes(true)) return;
  if (packageDialog && dialog.dataset.packageId === packageDialog && dialog.open) dialog.close();
  if (response === current && (current?.citations ?? []).some(({ scope }) => scope === 'released')) {
    response = undefined;
    const previous = root.querySelector('.ask-panel select[name="scope"]');
    root.querySelector('.answer')?.remove();
    if (previous) notify('An approved package became unavailable. Search again for current evidence.');
  }
}

async function changeDisclosure(path, body, identity) {
  const result = await api(path, { method: 'POST', body, identity });
  identity.signal.throwIfAborted();
  invalidateEvidence();
  await loadPrism(identity);
  if (!identity.signal.aborted) notify(`Disclosure ${result.status}.`);
}

function showDialog(title, body) {
  delete dialog.dataset.packageId;
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2><button class="button quiet icon-only" data-action="close" aria-label="Close">${icon('x')}</button></div>${body}`;
  if (!dialog.open) dialog.showModal();
}

function ingestDialog(id, decision = false) {
  const item = source(id);
  const metadata = item ? `<input type="hidden" name="sourceId" value="${esc(item.id)}"><p class="meta">Currently approved: v${version(item)?.number ?? '?'}. The new version will open a Memory PR.</p>` :
    `<div class="form-grid">
      <div class="field"><label for="ingest-title">Title</label><input id="ingest-title" name="title" required maxlength="140"></div>
      <div class="field"><label for="ingest-project">Project</label><input id="ingest-project" name="project" maxlength="100" placeholder="Platform"></div>
      <div class="field"><label for="ingest-kind">Source type</label><select id="ingest-kind" name="kind">${state.kinds.map((kind) => `<option value="${esc(kind)}" ${decision && kind === 'decision' ? 'selected' : ''}>${esc(cap(kind))}</option>`).join('')}</select></div>
    </div>
    ${state.sources.length ? `<details class="inspector"><summary>Link evidence dependencies</summary><div>${state.sources.map((entry) => `<label class="check"><input type="checkbox" name="dependency" value="${esc(entry.id)}">${esc(entry.title)}</label>`).join('')}</div></details>` : ''}`;
  showDialog(item ? `Propose a version · ${item.title}` : 'Add knowledge source', `<form data-form="ingest">${metadata}
    <div class="field"><label for="ingest-file">Upload a document</label><input id="ingest-file" type="file" name="file" accept=".pdf,.docx,.txt,.md"></div>
    <div class="field"><label for="ingest-text">Or paste source text</label><textarea id="ingest-text" name="text" rows="7" maxlength="48000" placeholder="Paste a policy, report, transcript, or decision record"></textarea></div>
    <p class="hint">TXT, Markdown, DOCX or PDF up to 5 MB (PDF up to 100 pages), or up to 48,000 characters of text. A file takes precedence over pasted text.</p>
    <p class="form-error" role="alert"></p><div class="row-actions"><button class="button primary">${icon('upload')}${item ? 'Propose version' : 'Ingest source'}</button></div></form>`);
}

function historyDialog(id) {
  const item = source(id);
  const newestFirst = [...item.versions].reverse();
  const depends = item.dependencies.map((dep) => source(dep));
  const usedBy = state.sources.filter((entry) => entry.dependencies.includes(item.id));
  const recordButtons = (records) => records.length
    ? `<ul class="link-list">${records.map((record) => `<li>${record ? button(record.title, `versions:${record.id}`, kindIcon(record.kind), 'quiet') : '<span class="meta">Unavailable record</span>'}</li>`).join('')}</ul>`
    : '<p class="meta">None recorded.</p>';
  showDialog(item.title, `<div class="row-actions"><p class="meta">${esc(cap(item.kind))} · ${esc(item.project || 'No project')}</p>${status(item.status)}</div>
    <h3>Versions</h3>
    <ul class="version-list">${newestFirst.map((entry) => {
      const change = state.changes.find((candidate) => candidate.proposed === entry.id);
      const lifecycle = entry.id === item.current
        ? status(['superseded', 'disputed', 'no longer applicable'].includes(item.status) ? item.status : 'current')
        : change?.status === 'review required' ? status('proposed') : change?.status === 'rejected' ? status('rejected') : status('historical');
      return `<li><div class="list-main"><strong>Version ${entry.number}</strong><p class="meta">${esc(entry.origin)} · ${esc(entry.by)} · ${time(entry.at)}</p></div>${lifecycle}${button('Read', `evidence:${id}:${entry.id}`, 'book-open')}</li>`;
    }).join('')}</ul>
    <h3>Depends on</h3>${recordButtons(depends)}
    <h3>Used by</h3>${recordButtons(usedBy)}
    ${version(item) ? `<h3>Current evidence</h3><pre class="evidence-text">${esc(version(item).text)}</pre>` : ''}
    ${inspector([['Record ID', item.id], ['Current version ID', item.current]])}`);
}

function reviewDialog(id) {
  const change = state.changes.find((entry) => entry.id === id);
  const opts = ['updated', 'confirmed valid', 'superseded', 'disputed', 'no longer applicable'];
  showDialog('Review Memory PR', `<form data-form="review" data-id="${esc(id)}">
    <p>${change.by === state.actor ? 'A different reviewer must approve this proposal. You can reject it with a rationale.' : 'Choose a disposition for each affected record. Approval applies the proposal and preserves original evidence.'}</p>
    ${change.affected.map((hit) => {
      const item = source(hit.sourceId);
      if (!item) return '';
      return `<fieldset data-hit="${esc(item.id)}"><legend>${esc(item.title)}</legend>
      <label>Disposition<select name="status:${esc(item.id)}"><option value="">Select a disposition</option>${opts.map((option) => `<option value="${esc(option)}">${esc(cap(option))}</option>`).join('')}</select></label>
      <label class="revision" hidden>Revised guidance<textarea name="text:${esc(item.id)}" maxlength="48000" rows="4">${esc(version(item, hit.base)?.text ?? '')}</textarea></label></fieldset>`;
    }).join('')}
    <label>Review rationale<textarea name="note" required maxlength="3000" rows="3" placeholder="Record what you verified and why."></textarea></label>
    <p class="form-error" role="alert"></p>
    <div class="row-actions review-choices">
      ${change.by === state.actor ? '' : `<button class="button primary" name="intent" value="approved">${icon('check')} Approve and apply</button>`}
      <button class="button" name="intent" value="rejected">${icon('x')} Reject proposal</button>
    </div>
    <div class="confirm-step" hidden>
      <p class="confirm-summary"></p>
      <div class="row-actions">
        <button type="button" class="button" data-confirm-back>Back</button>
        <button class="button primary" name="outcome" value="approved">Confirm approval</button>
        <button class="button primary" name="outcome" value="rejected">Confirm rejection</button>
      </div>
    </div>
  </form>`);
}

function showReviewConfirmation(form, outcome) {
  const change = state.changes.find((entry) => entry.id === form.dataset.id);
  if (!change) return;
  const item = source(change.sourceId);
  const error = form.querySelector('.form-error');
  if (outcome === 'approved') {
    const emptySelect = [...form.querySelectorAll('fieldset[data-hit] select')].find((select) => !select.value);
    if (emptySelect) {
      if (error) error.textContent = 'Choose a disposition for each affected record.';
      emptySelect.focus();
      return;
    }
  }
  if (error) error.textContent = '';
  const step = form.querySelector('.confirm-step');
  const summary = step.querySelector('.confirm-summary');
  summary.textContent = outcome === 'approved'
    ? `Approve the proposed version of ${item?.title ?? 'this source'} and apply ${change.affected.length} dispositions? This cannot be undone here.`
    : `Reject the proposed version of ${item?.title ?? 'this source'}? The current version stays.`;
  step.hidden = false;
  form.querySelector('.review-choices').hidden = true;
  step.querySelectorAll('button[name="outcome"]').forEach((choice) => { choice.hidden = choice.value !== outcome; });
  step.querySelector(`button[name="outcome"][value="${outcome}"]`)?.focus();
}

function hideReviewConfirmation(form) {
  const step = form.querySelector('.confirm-step');
  if (!step) return;
  step.hidden = true;
  const choices = form.querySelector('.review-choices');
  if (choices) choices.hidden = false;
  const error = form.querySelector('.form-error');
  if (error) error.textContent = '';
}

function toggleMenu() {
  mobileOpen = !mobileOpen;
  render();
  (mobileOpen ? root.querySelector('nav [aria-current="page"]') : root.querySelector('.mobile-menu'))?.focus();
}

function navigate(page) {
  mobileOpen = false;
  if (selectedPage() !== page || location.hash !== '#' + page) location.hash = page;
  else render();
}

function confirmDisclosure(action, id) {
  const record = prismView?.outgoing?.find((entry) => entry.id === id);
  if (!record) return notify('This release changed. Refresh sharing.', true);
  const title = prismView?.sources?.find((entry) => entry.id === record.sourceId)?.title ?? record.sourceId;
  const label = action === 'approve' ? 'Confirm approval' : action === 'reject' ? 'Confirm rejection' : 'Confirm revocation';
  const effect = action === 'approve' ? 'The recipient department will be able to read these four facts until the expiry.'
    : action === 'reject' ? 'Nothing is released. This proposal cannot be reopened.'
      : record.status === 'approved'
        ? 'The recipient loses access from their next read. Anything already read or copied cannot be recalled. This cannot be undone.'
        : 'This withdraws the proposal. If it was approved after this page loaded, the recipient loses access from their next read, and anything already read cannot be recalled.';
  const css = action === 'revoke' ? 'danger' : 'primary';
  showDialog(label, `<p>${esc(title)} → ${esc(deptName(record.recipientDepartment))}</p>
    ${packageFields(record.fields)}
    <p>Purpose ${esc(record.purpose)} · Expires ${time(record.expiresAt)}</p>
    <p>${esc(effect)}</p>
    <p class="form-error" role="alert"></p>
    <div class="row-actions">${button('Cancel', 'close')}<button class="button ${css}" data-prism-confirm="${action}:${esc(id)}">${esc(label)}</button></div>`);
}

function applyFilters() {
  const values = [...root.querySelectorAll('[data-filter]')].map((el) => [el.dataset.filter, el.value.trim().toLowerCase()]);
  const rows = [...root.querySelectorAll('[data-row]')];
  let shown = 0;
  for (const row of rows) {
    row.hidden = !values.every(([key, value]) => !value || (key === 'q' ? row.dataset.q.includes(value) : (row.dataset[key] ?? '').toLowerCase() === value));
    if (!row.hidden) shown += 1;
  }
  for (const group of root.querySelectorAll('[data-group]')) group.hidden = !group.querySelector('[data-row]:not([hidden])');
  const count = root.querySelector('[data-count]');
  if (count) count.textContent = `Showing ${shown} of ${rows.length}`;
  const none = root.querySelector('[data-none]');
  if (none) none.hidden = shown > 0;
}

async function act(target, identity) {
  const [action, id, extra, from, to] = target.dataset.action.split(':');
  switch (action) {
    case 'reload': return load(identity);
    case 'refresh-prism':
      await loadPrism(identity);
      identity.signal.throwIfAborted();
      return document.querySelector('[data-action="refresh-prism"]')?.focus();
    case 'menu': return toggleMenu();
    case 'logout': return signOut();
    case 'signin': return signIn(id);
    case 'retry-signout': return endSession(unconfirmedSignOut);
    case 'collapse': {
      sidebarCollapsed = !sidebarCollapsed;
      root.querySelector('.layout')?.classList.toggle('collapsed', sidebarCollapsed);
      target.setAttribute('aria-expanded', String(!sidebarCollapsed));
      const label = target.querySelector('.nav-text');
      if (label) label.textContent = sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar';
      return;
    }
    case 'ingest': return ingestDialog(id);
    case 'ingest-decision': return ingestDialog(undefined, true);
    case 'versions':
      if (!source(id)) {
        if (!await load(identity)) return;
        identity.signal.throwIfAborted();
        if (!source(id)) return notify('That record is not available. Reload the page.', true);
      }
      return historyDialog(id);
    case 'evidence': {
      const { title, version: record, status: lifecycle } = await api(`sources/${id}/versions/${extra}`, { identity });
      identity.signal.throwIfAborted();
      return showDialog(title, `<div class="row-actions">${tag(`Version ${record.number}`)}${status(lifecycle)}${button('All versions', `versions:${id}`, 'history', 'quiet')}</div>
      <p class="meta">${esc(record.origin)} · Added by ${esc(record.by)} · ${time(record.at)}</p><pre class="evidence-text">${highlight(record.text, from, to)}</pre>
      ${from ? '<p class="hint">The cited passage is marked.</p>' : ''}
      ${inspector([['Record ID', id], ['Version ID', record.id], ['SHA-256', record.hash], ['Cited characters', from ? `${from}–${to}` : '']])}`);
    }
    case 'package': {
      const item = await api(`prism/packages/${id}?purpose=${deliveryPurpose}`, { identity });
      identity.signal.throwIfAborted();
      const { component, delayDays, scheduleImpact, mitigation } = item.fields;
      showDialog('Approved delivery package', `<p>Released by ${esc(item.originDepartment)} for delivery planning · Expires ${time(item.expiresAt)}</p>
        <dl class="release-grid"><div><dt>Component</dt><dd>${esc(component)}</dd></div><div><dt>Delay (days)</dt><dd>${esc(delayDays)}</dd></div><div><dt>Schedule impact</dt><dd>${esc(scheduleImpact)}</dd></div><div><dt>Mitigation</dt><dd>${esc(mitigation)}</dd></div><div><dt>Approved</dt><dd>${time(item.approvedAt)}</dd></div></dl>
        <p class="hint">Only these typed fields were released. The original source stays in the releasing department.</p>
        ${inspector([['Package ID', item.id], ['Purpose', item.purpose]])}`);
      dialog.dataset.packageId = id;
      return;
    }
    case 'change': selectedChange = id; return navigate('ci');
    case 'select': selectedChange = id; render(); return root.querySelector(`[data-action="select:${id}"]`)?.focus();
    case 'review': return reviewDialog(id);
    case 'close': return dialog.close();
    case 'new-question':
      response = undefined;
      question = '';
      render();
      return document.querySelector('#question')?.focus();
    case 'clear-filters':
      for (const filter of root.querySelectorAll('[data-filter]')) filter.value = '';
      applyFilters();
      root.querySelector('[data-filter]')?.focus();
      return;
    case 'radar':
      await api(`discoveries/${id}/feedback`, { method: 'POST', body: { value: extra }, identity });
      if (!await load(identity)) return;
      identity.signal.throwIfAborted();
      document.querySelector('#main')?.focus({ preventScroll: true });
      return notify('Discovery feedback recorded.');
    case 'propose': {
      const result = await api('demo/propose', { method: 'POST', identity });
      identity.signal.throwIfAborted();
      if (!result.change) return notify('The revised policy is already current. Reset the demo to replay.');
      invalidateEvidence();
      selectedChange = result.change.id;
      if (!await load(identity)) return;
      identity.signal.throwIfAborted();
      navigate('ci');
      return notify('Policy version proposed. Review the dependency paths.');
    }
    case 'reset':
      return showDialog('Reset synthetic demo?', `<p>This clears sources and reviews from the current demo session.</p><div class="row-actions">${button('Cancel', 'close')}${button('Reset demo', 'confirm-reset', 'history', 'danger')}</div>`);
    case 'confirm-reset':
      await api('demo/reset', { method: 'POST', identity });
      identity.signal.throwIfAborted();
      invalidateEvidence();
      selectedChange = undefined;
      dialog.close();
      if (!await load(identity)) return;
      identity.signal.throwIfAborted();
      navigate('overview');
      return notify('Demo workspace reset.');
  }
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.repeat && event.target.closest('dialog button, button[data-prism-action]')) event.preventDefault();
  if (event.key === 'Escape' && mobileOpen) toggleMenu();
});

document.addEventListener('click', async (event) => {
  if (event.target.closest('.skip') && document.querySelector('#main')) {
    event.preventDefault();
    document.querySelector('#main').focus();
    return;
  }
  if (mobileOpen && event.target.closest('nav [aria-current="page"]')) {
    event.preventDefault();
    toggleMenu();
    return;
  }
  const back = event.target.closest('button[data-confirm-back]');
  if (back) {
    const form = back.closest('form');
    if (form) {
      hideReviewConfirmation(form);
      form.querySelector('button[name="intent"]')?.focus();
    }
    return;
  }
  const prismAction = event.target.closest('button[data-prism-action]');
  if (prismAction) {
    const [action, id] = prismAction.dataset.prismAction.split(':');
    confirmDisclosure(action, id);
    return;
  }
  const confirmed = event.target.closest('button[data-prism-confirm]');
  if (confirmed) {
    const [action, id] = confirmed.dataset.prismConfirm.split(':');
    const identity = session;
    confirmed.disabled = true;
    try {
      const revoke = action === 'revoke';
      await changeDisclosure(`prism/disclosures/${id}/${revoke ? 'revoke' : 'review'}`,
        revoke ? {} : { outcome: action === 'approve' ? 'approved' : 'rejected' }, identity);
      if (dialog.open && dialog.contains(confirmed)) {
        dialog.close();
        document.querySelector('#main')?.focus({ preventScroll: true });
      }
    } catch (error) {
      if (!identity.signal.aborted) {
        const slot = dialog.open && dialog.contains(confirmed) && dialog.querySelector('.form-error');
        if (slot) slot.textContent = error.message;
        else notify(error.message, true);
      }
    } finally {
      confirmed.disabled = false;
    }
    return;
  }
  const target = event.target.closest('button[data-action]');
  if (!target) return;
  const identity = session;
  target.disabled = true;
  try {
    await act(target, identity);
  } catch (error) {
    if (!identity.signal.aborted && error.name !== 'AbortError') notify(error.message, true);
  } finally {
    target.disabled = false;
  }
});

document.addEventListener('change', (event) => {
  const select = event.target.closest('[data-form="review"] select');
  if (select) {
    const revision = select.closest('fieldset').querySelector('.revision');
    if (revision) revision.hidden = select.value !== 'updated';
  }
  const form = event.target.closest('[data-form="review"]');
  if (form) hideReviewConfirmation(form);
});

document.addEventListener('input', (event) => {
  if (event.target.closest('[data-filter]')) applyFilters();
  const form = event.target.closest('[data-form="review"]');
  if (form) hideReviewConfirmation(form);
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form], form[data-prism]');
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  const submit = event.submitter;
  if (form.dataset.form === 'review' && submit?.name === 'intent') return showReviewConfirmation(form, submit.value);
  const identity = session;
  const signal = form.dataset.form === 'ask' || form.dataset.form === 'preflight'
    ? AbortSignal.any([identity.signal, evidenceRequests.signal]) : identity.signal;
  const submits = [...form.querySelectorAll('button')];
  const busy = form.querySelector('[data-busy]');
  if (busy) busy.textContent = busy.dataset.busy;
  submits.forEach((entry) => entry.disabled = true);
  form.setAttribute('aria-busy', 'true');
  try {
    if (form.dataset.prism === 'propose') {
      const { sourceId, recipientDepartment, component, delayDays, scheduleImpact, mitigation, expiresAt } = Object.fromEntries(data);
      await changeDisclosure('prism/disclosures', {
        sourceId, recipientDepartment, purpose: deliveryPurpose, expiresAt: new Date(expiresAt).toISOString(),
        fields: { component, delayDays: Number(delayDays), scheduleImpact, mitigation },
      }, identity);
    } else if (form.dataset.form === 'login') {
      switchIdentity(data.get('token').trim());
      root.innerHTML = '<main id="main" tabindex="-1" class="login"><p role="status">Loading workspace…</p></main>';
      await load(session);
    } else if (form.dataset.form === 'ask') {
      const query = data.get('query').trim();
      const scope = data.get('scope');
      const result = await api('ask', {
        method: 'POST', body: { query, followup: question, history: data.has('history'), useModel: data.has('model'), ...(scope === 'released' && { purpose: deliveryPurpose }) }, identity, signal,
      });
      signal.throwIfAborted();
      response = result;
      question = query;
      askedReleased = scope === 'released';
      if (selectedPage() === 'ask') {
        render();
        const nextForm = root.querySelector('[data-form="ask"]');
        nextForm.elements.history.checked = data.has('history');
        if (nextForm.elements.scope) nextForm.elements.scope.value = scope;
        if (nextForm.elements.model) nextForm.elements.model.checked = data.has('model');
        document.querySelector('#question').focus();
      }
    } else if (form.dataset.form === 'preflight') {
      const proposed = data.get('proposed').trim();
      const result = await api('preflight', { method: 'POST', body: { proposed }, identity, signal });
      signal.throwIfAborted();
      proposal = proposed;
      brief = result;
      if (selectedPage() === 'preflight') {
        render();
        root.querySelector('[data-form="preflight"] textarea').focus();
      }
    } else if (form.dataset.form === 'ingest') {
      const { file, dependency, ...metadata } = Object.fromEntries(data);
      if (data.has('dependency')) metadata.dependencies = data.getAll('dependency');
      let body = metadata;
      if (file.size) {
        body = new FormData();
        body.append('file', file);
        body.append('metadata', JSON.stringify(metadata));
      }
      const result = await api('ingest', { method: 'POST', body, identity });
      signal.throwIfAborted();
      if (!result.duplicate) invalidateEvidence();
      dialog.close();
      if (!await load(identity)) return;
      signal.throwIfAborted();
      if (result.change) { selectedChange = result.change.id; navigate('ci'); }
      else navigate('library');
      notify(result.duplicate ? 'This version is already recorded.' : 'Source processed successfully.');
    } else if (form.dataset.form === 'review') {
      const outcome = submit?.value;
      const actions = Object.fromEntries([...form.querySelectorAll('fieldset')].map((fieldset) => {
        const id = fieldset.dataset.hit;
        const disposition = data.get(`status:${id}`);
        return [id, { status: disposition, ...(disposition === 'updated' && { text: data.get(`text:${id}`) }) }];
      }));
      await api(`changes/${form.dataset.id}/review`, { method: 'POST', body: { outcome, note: data.get('note'), actions }, identity });
      signal.throwIfAborted();
      invalidateEvidence();
      dialog.close();
      if (!await load(identity)) return;
      signal.throwIfAborted();
      document.querySelector('#main')?.focus({ preventScroll: true });
      notify(outcome === 'approved' ? 'Approved guidance is now current.' : 'Proposal rejected. Approved guidance is preserved.');
    }
  } catch (error) {
    if (signal.aborted || error.name === 'AbortError') return;
    const message = form.querySelector('.form-error');
    if (message) message.textContent = error.message;
    else notify(error.message, true);
  } finally {
    submits.forEach((entry) => entry.disabled = false);
    form.removeAttribute('aria-busy');
    if (busy) busy.textContent = '';
  }
});

addEventListener('focus', () => {
  // A demo identity can be switched in another tab. Checking clears this page if so.
  if (state?.session) void api('state').catch(() => {});
  void refreshVisibleReleases();
});
// The drawer has no close control above the mobile breakpoint.
matchMedia('(min-width: 768px)').addEventListener('change', (event) => {
  if (!event.matches || !mobileOpen || !state) return;
  mobileOpen = false;
  render();
});
addEventListener('hashchange', () => {
  mobileOpen = false;
  render();
  document.querySelector('#main')?.focus({ preventScroll: true });
});
root.innerHTML = '<main id="main" tabindex="-1" class="login"><p role="status">Loading workspace…</p></main>';
await load();
