import './style.css';
import { renderPrism, packageFields, ownerTrack, recipientTrack, trackState } from './prism-ui.js';
import { renderCourtView, mountCourt, resetCourtState, isCourtHash, handleCourtClick, handleCourtSubmit } from './court-ui.js';
import benchmark from '../bench/results/summary.json';
import { icon, esc, cap, status, tag, dept, deptName, time, notice, empty, inspector, foldToggle } from './ui.js';
import { boundaryArt, knowledgeMapArt, lineageArt, lineageModel, markChangedWords, changedWordSnippet } from './art.js';

// Four primary destinations. Memory and Explore hold sub-pages shown as tabs; every
// sub-page keeps its own hash, so old links still open the same page.
const briefingLink = ['overview', 'Briefing'];
const sections = [
  ['Memory', [
    ['library', 'Knowledge Library'], ['decisions', 'Decision DNA'], ['timeline', 'Knowledge Timeline'], ['reviews', 'Memory PR'],
  ]],
  ['Explore', [
    ['ask', 'Ask Nexus'], ['radar', 'ECHO Radar'], ['ci', 'Knowledge CI'], ['preflight', 'Decision Preflight'],
  ]],
];
// Sharing exists only in PRISM mode; legacy mode shows no destination that leads nowhere.
const sharingLink = ['prism', 'Sharing'];
const courtLink = ['court', 'Court'];
const pageNames = () => [['overview', 'Briefing'], ...sections.flatMap(([, entries]) => entries),
  ...(state?.prism ? [['prism', 'Privacy Control Center']] : []),
  ...(state?.court?.available ? [['court', 'Nexus Court']] : [])];
const sectionOf = (page) => sections.find(([, entries]) => entries.some(([id]) => id === page));
const deliveryPurpose = 'delivery-planning';
const root = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
let state;
let token = sessionStorage.getItem('nexus_access') ?? '';
let response;
let brief;
let explanation;
let proposal = '';
let question = '';
// A question is context only for the next one asked in the same search scope.
let questionScope;
let selectedChange;
let askedReleased = false;
let prismView;
let mapOpen = false;
// Memory reading pane: the chosen record and version. On a phone the pane replaces the list.
let reading = { id: undefined, version: undefined, open: false };
let proposeOpen = false;
let session = new AbortController();
let evidenceRequests = new AbortController();
let releaseRefresh;
let prismRead = 0;
const releasedQuestionsShown = new Set();
const normalizeQuestion = (text) => String(text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const selectedPage = () => (state?.court?.available && isCourtHash())
  ? 'court'
  : (pageNames().some(([id]) => id === location.hash.slice(1)) ? location.hash.slice(1) : 'overview');
const source = (id) => state.sources.find((entry) => entry.id === id);
const version = (item, id = item?.current) => item?.versions.find((entry) => entry.id === id);
const pending = () => state.changes.filter((entry) => entry.status === 'review required');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const canWrite = () => !(state.prism && state.role === 'reader');
const button = (label, action, glyph, css = '', ariaLabel = '') => `<button class="button ${css}" data-action="${action}"${ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : ''}>${glyph ? icon(glyph) : ''}${esc(label)}</button>`;
const link = (label, page, css = '', ariaLabel = '') => `<a class="button ${css}" href="#${page}"${ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : ''}>${esc(label)} ${icon('arrow-right')}</a>`;
const kindIcon = (kind) => ({ policy: 'shield-check', decision: 'git-branch', runbook: 'book-open', project: 'network', incident: 'activity', issue: 'activity' }[kind] ?? 'file-text');
const ROLE_LABELS = { reviewer: 'Reviewer', contributor: 'Contributor', reader: 'Reader, read only' };
const workspaceLabel = () => state.demo ? 'Synthetic demo workspace' : state.session ? 'Synthetic preview workspace' : 'Private workspace';

function invalidateEvidence() {
  evidenceRequests.abort();
  evidenceRequests = new AbortController();
  response = brief = explanation = undefined;
  question = proposal = '';
}

function switchIdentity(next) {
  session.abort();
  session = new AbortController();
  invalidateEvidence();
  resetCourtState();
  askedReleased = false;
  mapOpen = false;
  proposeOpen = false;
  reading = { id: undefined, version: undefined, open: false };
  releasedQuestionsShown.clear();
  clearInterval(releaseRefresh);
  prismRead += 1;
  prismView = undefined;
  token = next;
  if (token) sessionStorage.setItem('nexus_access', token);
  else sessionStorage.removeItem('nexus_access');
  state = selectedChange = undefined;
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
  ['buyer', 'Procurement Buyer', 'Procurement', 'package-plus', 'Origin contributor', 'Add private sources and propose delivery releases. Cannot approve them.'],
  ['reviewer', 'Independent Reviewer', 'Procurement', 'shield-check', 'Approval gate', 'Inspect evidence, then approve, reject or revoke proposed releases.'],
  ['planner', 'Production Planner', 'Production', 'factory', 'Read-only recipient', 'Read approved delivery packages. Procurement sources stay private.'],
];
let unconfirmedSignOut = '';

function showRoles(message = '', busy = '') {
  document.title = 'Choose an identity · Neural Nexus';
  root.innerHTML = `<main id="main" tabindex="-1" class="role-login" aria-busy="${Boolean(busy)}">
    <header class="role-intro">
      <span class="role-mark">${icon('network')}</span>
      <h1>NEURAL NEXUS</h1>
      <p class="role-lead">Organizational memory with a boundary you can see.</p>
      <p class="role-sub">Each department keeps its own vault. A few typed facts reach another department only after a separate person approves them.</p>
    </header>
    <section class="role-choose" aria-labelledby="role-choose-title">
      <h2 id="role-choose-title">Choose a demonstration identity</h2>
      <p class="role-hint">The demonstration runs in this order. Each identity has one action.</p>
      <p class="role-status" role="status">${busy === 'signout' ? 'Signing out…' : busy ? 'Opening workspace…' : ''}</p>
      <p class="form-error" role="alert">${esc(message)}</p>
      ${unconfirmedSignOut && !busy ? `<div class="row-actions">${button('Retry sign-out', 'retry-signout', 'x')}</div>` : ''}
      <ol class="role-list">${demoRoles.map(([key, name, department, glyph, posture, description], index) => `<li class="role-row">
        <span class="role-num" aria-hidden="true">${index + 1}</span>
        <div class="role-text">
          <h3>${esc(name)}</h3>
          <p class="role-meta">${dept(department.toLowerCase())}<span aria-hidden="true">·</span><span>${esc(posture)}</span></p>
          <p>${esc(description)}</p>
        </div>
        <button class="button role-action" data-action="signin:${key}" aria-label="Continue as ${esc(name)}" ${busy ? 'disabled' : ''}>${icon(glyph)}${busy === key ? 'Opening…' : 'Continue'}</button>
      </li>`).join('')}</ol>
      <div class="notice notice-warning role-disclaimer">${icon('triangle-alert')}<div><strong>Synthetic demonstration</strong><p>Anyone with this link can choose any identity, so enter no real data. These separate demo identities do not show that two different people took part.</p></div></div>
    </section>
    <section class="role-art" aria-label="How sharing works">
      ${boundaryArt({ tone: 'dark' })}
    </section>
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

async function syncPrismView(identity = session) {
  if (!state?.prism) return;
  const read = ++prismRead;
  try {
    const view = await api(`prism?purpose=${deliveryPurpose}`, { identity });
    if (identity.signal.aborted || read !== prismRead) return;
    prismView = view;
  } catch (error) {
    if (identity.signal.aborted) throw error;
  }
}

async function load(identity = session, sessionId) {
  try {
    const updated = await api('state', { identity, ...(sessionId && { sessionId }) });
    identity.signal.throwIfAborted();
    state = updated;
    if (state.prism && selectedPage() !== 'prism') {
      await syncPrismView(identity);
      identity.signal.throwIfAborted();
    }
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
    const shared = (item.evidence?.overlap ?? []).slice(0, 4);
    return `<article class="radar radar-compact">
      <div class="radar-pair">
        <div class="radar-pair-side">
          <p class="meta">Current issue · ${esc(issue.project || 'No project')}</p>
          <p class="record-title">${esc(issue.title)}</p>
        </div>
        <div class="radar-pair-bridge" aria-hidden="true">
          <svg class="art-svg" viewBox="0 0 120 24" preserveAspectRatio="none" focusable="false"><path d="M4 12 C40 0 80 24 116 12" class="bridge-line" /><circle cx="4" cy="12" r="3.5" class="bridge-end" /><circle cx="116" cy="12" r="3.5" class="bridge-end" /></svg>
        </div>
        <div class="radar-pair-side">
          <p class="meta">Past incident · ${esc(incident.project || 'No project')}</p>
          <p class="record-title">${esc(incident.title)}</p>
        </div>
      </div>
      <p class="radar-shared"><span class="meta">Possible relationship · Not a verified root cause.</span>${shared.length ? ` Shared terms: ${shared.map((term) => `<span class="term">${esc(term)}</span>`).join(' ')}` : ''}</p>
      ${solution}
      ${button('View incident evidence', `evidence:${incident.id}:${item.incidentVersion}`, 'book-open', 'quiet', `View incident evidence for ${incident.title}`)}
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
    ${event.changeId ? button('View', `change:${event.changeId}`, 'chevron-right', 'quiet', `View ${event.action} for ${subject}`) : ''}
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

function attentionSentence(changes, releases) {
  if (!changes && !releases) return 'Nothing is waiting for a decision.';
  const parts = [changes ? plural(changes, 'source change') : '', releases ? plural(releases, 'release proposal') : ''].filter(Boolean);
  return `${parts.join(' and ')} ${changes + releases === 1 ? 'is' : 'are'} waiting.`;
}

function knowledgeMapSection() {
  const heading = `<div class="section-head"><div><h2>Knowledge map</h2><p class="meta">Recorded links only.</p></div><button type="button" class="button quiet" data-action="disclose:map-body" aria-expanded="${mapOpen}" aria-controls="map-body">${mapOpen ? 'Hide map' : 'Show map'}</button></div>`;
  const wrap = (html) => `<div id="map-body" class="map-body"${mapOpen ? '' : ' hidden'}>${html}</div>`;
  if (!state.sources.length) {
    return `<section class="section-block overview-map">${heading}${wrap(empty('No sources to map yet', canWrite() ? {
      purpose: 'The map draws the sources in your vault and the dependency links between them.',
      reason: 'This vault has no sources yet.',
      nextAction: 'Add a source, and link later sources to the evidence they rely on.',
      outcome: 'Linked records appear here, and a proposed change shows which of them it reaches.',
      actionHtml: button('Add first source', 'ingest', 'plus'),
    } : {
      purpose: 'The map draws the sources in your vault and the dependency links between them.',
      reason: 'This vault has no sources yet, and this identity is read only.',
      nextAction: 'Contributors in your department add sources.',
      outcome: 'Linked records appear here once they exist.',
    }))}</section>`;
  }
  return `<section class="section-block overview-map">${heading}${wrap(knowledgeMapArt(state))}</section>`;
}

// Briefing stream: one chronological list built only from recorded changes,
// discoveries, releases this identity may see, and source events.
const clock = (at) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(at));
const dayOf = (at) => new Date(at).toLocaleDateString(undefined, { dateStyle: 'long' });
const sheetButton = (record, action, label, extra = '') => `<button type="button" class="sheet${record?.versions?.length > 1 ? ' sheet-stack' : ''}" data-action="${esc(action)}" aria-label="${esc(label)}">${extra}<span class="sheet-title">${esc(record?.title ?? 'Unavailable record')}</span></button>`;

function fanout(change) {
  const model = lineageModel(change, source);
  if (!model) return '';
  const pendingChange = change.status === 'review required';
  const children = new Map();
  for (const edge of model.edges) {
    if (!children.has(edge.from)) children.set(edge.from, []);
    if (!children.get(edge.from).includes(edge.to)) children.get(edge.from).push(edge.to);
  }
  const placed = new Set([model.root.id]);
  const branch = (id) => {
    const kids = (children.get(id) ?? []).filter((kid) => !placed.has(kid));
    kids.forEach((kid) => placed.add(kid));
    if (!kids.length) return '';
    return `<ul>${kids.map((kid) => {
      const record = source(kid);
      const node = model.nodes.find((entry) => entry.id === kid);
      const hitStatus = model.statusOf.get(kid);
      return `<li>${record ? sheetButton(record, `evidence:${kid}:${record.current}`, `Open ${record.title}`) : '<span class="sheet">Unavailable record</span>'}${!pendingChange && hitStatus ? `<span class="meta">${esc(cap(hitStatus))}</span>` : ''}${node ? branch(kid) : ''}</li>`;
    }).join('')}</ul>`;
  };
  return `<div class="fanout ${pendingChange ? 'fan-pending' : 'fan-recorded'}" aria-label="${esc(`Records reached along recorded links: ${model.nodes.length - 1}`)}">${branch(model.root.id)}</div>`;
}

function changeEntry(change) {
  const record = source(change.sourceId);
  if (!record) return '';
  const base = version(record, change.base);
  const proposed = version(record, change.proposed);
  const snippet = changedWordSnippet(base?.text, proposed?.text);
  return `<div class="shape change-shape">
    <button type="button" class="sheet sheet-stack sheet-hot" data-action="change:${esc(change.id)}" aria-label="${esc(`Open change for ${record.title}`)}">
      <span class="sheet-title">${esc(record.title)}</span>
      <span class="sheet-ver">v${esc(base?.number ?? '?')} → v${esc(proposed?.number ?? '?')}</span>
      ${snippet ? `<span class="diff-snip">${snippet}</span>` : ''}
    </button>
    ${fanout(change)}
  </div>`;
}

function discoveryEntry(item) {
  const issue = source(item.issue);
  const incident = source(item.incident);
  if (!issue || !incident) return '';
  const words = (item.evidence?.overlap ?? []).slice(0, 6);
  return `<div class="shape match-shape">
    ${sheetButton(issue, `evidence:${issue.id}:${item.issueVersion}`, `Open current issue ${issue.title}`, `<span class="sheet-kind">${esc(issue.project || 'Issue')}</span>`)}
    <div class="match-join"><span class="join-line" aria-hidden="true"></span>
      <ul class="shared-words" aria-label="Shared words">${words.map((word) => `<li>${esc(word)}</li>`).join('')}</ul>
      <span class="join-label">possible match · not a verified cause</span></div>
    ${sheetButton(incident, `evidence:${incident.id}:${item.incidentVersion}:${item.evidence?.start ?? ''}:${item.evidence?.end ?? ''}`, `Open past incident ${incident.title}`, `<span class="sheet-kind">${esc(incident.project || 'Incident')}</span>`)}
  </div>`;
}

function addedEntry(events) {
  const records = events.map((event) => source(event.sourceId)).filter(Boolean);
  if (!records.length) return '';
  return `<ul class="shape sheet-row">${records.slice(0, 8).map((record) => `<li>${sheetButton(record, `evidence:${record.id}:${record.current}`, `Open ${record.title}`, `<span class="sheet-kind">${icon(kindIcon(record.kind))}${esc(record.kind)}</span>`)}</li>`).join('')}${records.length > 8 ? `<li class="meta">+${records.length - 8}</li>` : ''}</ul>`;
}

function streamItems() {
  const items = [];
  for (const change of state.changes.slice(0, 6)) {
    items.push({ at: change.reviewedAt ?? change.at, glyph: 'file-diff', label: 'Changed', badge: status(change.status), html: changeEntry(change) });
  }
  for (const item of state.discoveries.filter((entry) => entry.feedback !== 'dismissed').slice(0, 3)) {
    items.push({ at: item.at, glyph: 'radar', label: 'Rediscovered', badge: '', html: discoveryEntry(item) });
  }
  if (state.prism) {
    const titles = prismView?.sources ?? [];
    for (const item of (prismView?.outgoing ?? []).slice(0, 6)) {
      const title = titles.find((entry) => entry.id === item.sourceId)?.title ?? source(item.sourceId)?.title ?? 'Unavailable record';
      const record = source(item.sourceId);
      const s = trackState(item);
      items.push({ at: item.closedAt ?? item.reviewedAt ?? item.proposedAt, glyph: 'share-2', label: `Release · ${s}`, badge: '',
        html: ownerTrack(item, { title, versionNumber: record?.versions?.find((entry) => entry.id === item.versionId)?.number, versions: record?.versions?.length ?? 1 }) });
    }
    for (const item of (prismView?.incoming ?? []).slice(0, 6)) {
      items.push({ at: item.approvedAt, glyph: 'share-2', label: 'Released to you', badge: '',
        html: recipientTrack(item, `<span class="track-actions"><button class="button quiet" data-action="package:${esc(item.id)}">${icon('book-open')}Inspect approved package</button></span>`) });
    }
  }
  // Consecutive "Source added" events become one entry of sheets.
  let run = [];
  const flush = () => {
    if (run.length) items.push({ at: run[0].at, glyph: 'file-text', label: run.length === 1 ? 'Source added' : `${run.length} sources added`, badge: '', html: addedEntry(run) });
    run = [];
  };
  for (const event of state.events.slice(0, 40)) {
    if (event.action === 'Source added' && source(event.sourceId)) run.push(event);
    else flush();
  }
  flush();
  return items.filter((item) => item.html && !Number.isNaN(Date.parse(item.at)))
    .sort((left, right) => Date.parse(right.at) - Date.parse(left.at)).slice(0, 12);
}

function streamSection() {
  const items = streamItems();
  const head = `<div class="section-head"><h2 id="stream-title">Stream</h2><p class="stream-links">${link('Timeline', 'timeline', 'quiet')}${link('Radar', 'radar', 'quiet')}${link('Knowledge CI', 'ci', 'quiet')}</p></div>`;
  if (!items.length) return `<section class="section-block stream" aria-labelledby="stream-title">${head}<p class="empty-line">Nothing recorded yet.</p></section>`;
  let day = '';
  return `<section class="section-block stream" aria-labelledby="stream-title">${head}
    <ol class="stream-list">${items.map((item) => {
      const key = dayOf(item.at);
      const dayMark = key !== day ? `<li class="stream-day"><h3>${esc(key)}</h3></li>` : '';
      day = key;
      return `${dayMark}<li class="stream-item">
        <p class="stream-kind">${icon(item.glyph)}<time datetime="${esc(item.at)}">${esc(clock(item.at))}</time><span>${esc(item.label)}</span>${item.badge}</p>
        ${item.html}
      </li>`;
    }).join('')}</ol>
  </section>`;
}

// The records the leading change reaches, along recorded dependency links only.
function dependencyTrace(change) {
  const root = change && source(change.sourceId);
  const hits = (change?.affected ?? []).filter((hit) => source(hit.sourceId));
  if (!root || !hits.length) return '';
  const base = version(root, change.base);
  const proposed = version(root, change.proposed);
  const via = (hit) => hit.path.length === 2 ? 'Direct link'
    : `Through ${hit.path.slice(1, -1).map((id) => source(id)?.title ?? 'an unavailable record').join(', then ')}`;
  return `<aside class="overview-trace" aria-labelledby="overview-trace-title">
    <h2 id="overview-trace-title">Change reaches ${plural(change.affected.length, 'record')}</h2>
    <p class="trace-origin"><strong>${esc(root.title)}</strong><span>${base && proposed ? `Version ${base.number} → ${proposed.number}, proposed` : 'Proposed change'}</span></p>
    <ul class="trace-branches">${hits.slice(0, 6).map((hit) => {
      const record = source(hit.sourceId);
      return `<li><button type="button" class="trace-link" data-action="evidence:${esc(record.id)}:${esc(hit.base)}" aria-label="${esc(`Read ${record.title}, reached by this change`)}">${esc(record.title)}</button><span>${esc(`${cap(record.kind)} · ${via(hit)}`)}</span></li>`;
    }).join('')}</ul>
    ${hits.length > 6 ? `<p class="meta">${hits.length - 6} more in Knowledge CI.</p>` : ''}
  </aside>`;
}

// The newest delivery release that is live now, as this identity is allowed to see it.
function currentRelease() {
  if (!state.prism) return undefined;
  const live = (item) => Date.parse(item.expiresAt) > Date.now();
  return (prismView?.incoming ?? []).find(live)
    ?? (prismView?.outgoing ?? []).find((item) => item.status === 'approved' && live(item));
}

function releaseAside(item, css) {
  if (!item) return '';
  const from = item.originDepartment ?? item.ownerDepartment;
  return `<aside class="${css} overview-release" aria-labelledby="release-aside-title">
    <h2 id="release-aside-title">Approved delivery update</h2>
    <p class="meta">${esc(`${from ? deptName(from) : 'Releasing department'} → ${deptName(item.recipientDepartment)}`)}</p>
    ${packageFields(item.fields)}
    <p>${link('Open sharing', 'prism', 'quiet', 'Open this live release in Sharing')}</p>
  </aside>`;
}

function overview() {
  const open = pending();
  const pendingReleases = state.prism ? (prismView?.outgoing ?? []).filter((item) => item.status === 'pending') : [];
  const attentionCount = open.length + pendingReleases.length;
  const policy = state.sources.find((item) => item.kind === 'policy' && item.title === 'Production retry policy');
  const latest = state.changes.find((item) => item.sourceId === policy?.id);
  const simulation = state.demo && (!latest || latest.status === 'rejected');
  const now = Date.now();
  const releaseSourceTitle = (item) => prismView?.sources?.find((entry) => entry.id === item.sourceId)?.title ?? source(item.sourceId)?.title ?? 'Unavailable record';
  const releaseMeta = (item) => {
    const component = item.fields?.component ? `${item.fields.component} · ` : '';
    if (Date.parse(item.expiresAt) <= now) return `${component}Expired before review.`;
    if (state.role !== 'reviewer') return `${component}Release proposal · Waiting for a reviewer.`;
    if (item.proposedBy === state.actor) return `${component}Yours · another reviewer decides.`;
    return `${component}Release proposal · Waiting for your decision.`;
  };
  const changeRows = open.slice(0, 4).map((change, index) => {
    const title = source(change.sourceId)?.title ?? 'Unavailable record';
    const who = state.role !== 'reviewer' ? 'awaiting a reviewer' : change.by === state.actor ? 'another reviewer decides' : 'your decision';
    return `<li class="attention-record">
      <div class="list-main"><strong class="record-title">${esc(title)}</strong><p class="meta">${esc(`Reaches ${plural(change.affected.length, 'record')} · ${who}`)}</p></div>
      ${status(change.status)}${button('Inspect impact', `change:${change.id}`, 'arrow-right', index === 0 ? 'primary' : '', `Inspect impact for ${title}`)}
    </li>`;
  }).join('');
  const releaseRows = pendingReleases.slice(0, 4).map((item, index) => {
    const expired = Date.parse(item.expiresAt) <= now;
    const primary = !open.length && index === 0 ? 'primary' : '';
    const releaseTitle = releaseSourceTitle(item);
    return `<li class="attention-record">
      <div class="list-main"><strong class="record-title">${esc(releaseTitle)} → ${esc(deptName(item.recipientDepartment))}</strong><p class="meta">${esc(releaseMeta(item))}</p></div>
      ${status(expired ? 'expired' : item.status)}${link('Open sharing', 'prism', primary, `Open sharing for ${releaseTitle} to ${deptName(item.recipientDepartment)}`)}
    </li>`;
  }).join('');
  const emptyAction = !canWrite()
    ? link('Open approved packages', 'prism', 'primary')
    : simulation ? button('Simulate policy update', 'propose', 'git-branch', 'primary')
      : latest ? button('View change impact', `change:${latest.id}`, 'workflow', 'primary')
        : link('Open Knowledge Library', 'library', 'primary');
  // A reader has no source change to trace, so the live release sits beside the lead instead.
  const live = currentRelease();
  const leadRelease = !open.length && state.role === 'reader' && Boolean(live);
  const trace = leadRelease ? releaseAside(live, 'overview-trace') : dependencyTrace(open[0]);
  const release = leadRelease ? '' : releaseAside(live, 'section-block');
  return `<div class="page overview-page">
    <header class="page-heading overview-head"><div><h1>Briefing</h1>${state.department ? `<p>${esc(deptName(state.department))}</p>` : ''}</div></header>
    <div class="overview-lead${trace ? ' has-trace' : ''}">
      <section class="panel overview-attention${attentionCount ? ' has-attention' : ''}" aria-labelledby="attention-title">
        <div class="attention-head">
          <h2 id="attention-title">Needs your attention</h2>
          <p class="attention-status">${attentionCount ? icon('circle-alert') : icon('circle-check')}<span>${esc(attentionSentence(open.length, pendingReleases.length))}</span></p>
        </div>
        ${attentionCount
          ? `<ul class="attention-list">${changeRows}${releaseRows}</ul>
            ${open.length > 4 ? `<p class="meta">${open.length - 4} more in Memory PR.</p>` : ''}
            ${pendingReleases.length > 4 ? `<p class="meta">${pendingReleases.length - 4} more in Privacy Control Center.</p>` : ''}`
          : `<div class="row-actions">${emptyAction}${state.demo && latest ? button('Reset demo', 'reset', 'history', 'danger') : ''}</div>`}
      </section>
      ${trace}
    </div>
    <div class="overview-body${release ? ' has-release' : ''}">
      ${streamSection()}
      ${release}
    </div>
    ${knowledgeMapSection()}
    ${state.demo ? `<div class="overview-bench">${evaluationCard()}</div>` : ''}
  </div>`;
}

// Reading pane beside the Memory index: one record, the chosen version and its recorded links.
function recordPane() {
  const item = source(reading.id);
  if (!item) return '<section class="record-detail" id="record-detail" tabindex="-1" aria-label="Reading pane"><p class="meta">Select a record to read its evidence here.</p></section>';
  const shown = version(item, reading.version) ?? version(item);
  const links = (records) => records.length
    ? `<ul class="link-list">${records.map((record) => `<li>${record ? `<button type="button" class="button quiet" data-action="record:${esc(record.id)}" aria-label="${esc(`Show linked record ${record.title}`)}">${esc(record.title)}</button>` : '<span class="meta">Unavailable record</span>'}</li>`).join('')}</ul>`
    : '<p class="meta">No recorded links.</p>';
  return `<section class="record-detail" id="record-detail" tabindex="-1" aria-label="Reading pane">
    <button type="button" class="button quiet record-back" data-action="record-back">Back to records</button>
    <p class="meta">${esc(`${cap(item.kind)} · ${item.project || 'No project'}`)}${state.prism ? ` · Private to ${esc(deptName(state.department))}` : ''}</p>
    <p class="record-heading">${esc(item.title)}</p>
    ${shown ? `<p class="meta">${esc(shown.origin)} · ${esc(shown.by)} · ${time(shown.at)}</p>
    <div class="field record-version"><label for="record-version">Version shown</label><select id="record-version">${[...item.versions].reverse().map((entry) => `<option value="${esc(entry.id)}"${entry.id === shown.id ? ' selected' : ''}>${esc(`Version ${entry.number}${entry.id === item.current ? ' · current' : ''}`)}</option>`).join('')}</select></div>
    <blockquote class="record-text">${esc(shown.text)}</blockquote>` : '<p>No version of this record is available.</p>'}
    <details class="record-links"><summary>Recorded relationships</summary>
      <div><h3>Depends on</h3>${links(item.dependencies.map((id) => source(id)))}
      <h3>Used by</h3>${links(state.sources.filter((entry) => entry.dependencies.includes(item.id)))}</div>
    </details>
  </section>`;
}

// Updates the pane in place, so typed filters and the list position stay as they were.
function showRecord() {
  const pane = root.querySelector('#record-detail');
  if (!pane) return;
  pane.outerHTML = recordPane();
  root.querySelector('.memory-split')?.classList.toggle('is-reading', reading.open);
  for (const control of root.querySelectorAll('.record-open')) {
    if (control.dataset.action === `record:${reading.id}`) control.setAttribute('aria-current', 'true');
    else control.removeAttribute('aria-current');
  }
}

function library(decisions = false) {
  const items = decisions ? state.sources.filter((item) => item.kind === 'decision') : state.sources;
  const rowStatus = (item) => pending().some((change) => change.affected.some((hit) => hit.sourceId === item.id) || change.sourceId === item.id) ? 'review required' : item.status;
  const distinct = (values) => [...new Set(values.filter(Boolean))];
  const title = decisions ? 'Decision DNA' : 'Knowledge Library';
  const subtitle = decisions ? 'Recorded decisions with their reasoning and links.' : 'Original evidence, its versions and what depends on it.';
  if (!items.length) {
    return `${heading(title, subtitle)}<div class="page">${canWrite()
      ? decisions
        ? empty('No decision records yet', {
          purpose: 'Decision DNA tracks engineering and policy choices with their rationale and supporting evidence.',
          reason: 'No decision records have been added to this vault yet.',
          nextAction: 'Add a decision record with its rationale and dependencies.',
          outcome: 'It becomes searchable and linked in dependency impact analysis.',
          actionHtml: button('Add decision record', 'ingest-decision', 'plus', 'primary'),
        })
        : empty('No sources yet', {
          purpose: 'Knowledge Library stores original evidence, versions, and dependency links in your vault.',
          reason: 'No source documents have been ingested into this vault yet.',
          nextAction: 'Add a document or paste source text to establish your first record.',
          outcome: 'You can search it, track versions, and link dependent records.',
          actionHtml: button('Add first source', 'ingest', 'plus', 'primary'),
        })
      : empty('No sources in this vault', {
        purpose: 'Sources belonging to your department vault appear here.',
        reason: 'This account is read-only and this vault has no sources yet.',
        nextAction: 'Contributors in your department add sources, or visit Privacy Control Center for packages shared with you.',
        outcome: 'Approved delivery packages appear in Privacy Control Center.',
      })}</div>`;
  }
  if (!items.some((item) => item.id === reading.id) && !(reading.open && source(reading.id))) reading = { id: items[0].id, version: undefined, open: false };
  const kinds = distinct(items.map((item) => item.kind));
  const projects = distinct(items.map((item) => item.project));
  const statuses = distinct(items.map((item) => rowStatus(item)));
  return `${heading(title, subtitle)}
  <div class="page">
    <section class="section-block filters-bar fold">
      <div class="filters">
        <div class="field"><label for="filter-q">Find a source</label><input id="filter-q" type="search" data-filter="q"></div>
        ${decisions ? '' : `<div class="field fold-body"><label for="filter-kind">Filter by kind</label><select id="filter-kind" data-filter="kind"><option value="">All</option>${kinds.map((kind) => `<option value="${esc(kind)}">${esc(cap(kind))}</option>`).join('')}</select></div>`}
        <div class="field fold-body"><label for="filter-project">Filter by project</label><select id="filter-project" data-filter="project"><option value="">All</option>${projects.map((project) => `<option value="${esc(project)}">${esc(project)}</option>`).join('')}</select></div>
        <div class="field fold-body"><label for="filter-status">Filter by status</label><select id="filter-status" data-filter="status"><option value="">All</option>${statuses.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join('')}</select></div>
      </div>
      ${foldToggle('Filters')}
      <p class="meta" role="status" data-count>Showing ${items.length} of ${items.length}</p>
      <div class="empty" data-none hidden><strong>No sources match these filters.</strong> <button class="button" data-action="clear-filters">Clear filters</button></div>
    </section>
    <div class="memory-split${reading.open ? ' is-reading' : ''}">
    <section class="memory-index" aria-label="Records"><div class="source-list">${items.map((item) => {
      const statusValue = rowStatus(item);
      const usedBy = state.sources.filter((entry) => entry.dependencies.includes(item.id)).length;
      const first = item.versions[0];
      return `<article class="source-row record-card" data-row data-q="${esc(item.title.toLowerCase())}" data-kind="${esc(item.kind)}" data-project="${esc(item.project ?? '')}" data-status="${esc(statusValue)}">
        <div class="source-body">
          <h2><button type="button" class="record-open" data-action="record:${esc(item.id)}"${item.id === reading.id ? ' aria-current="true"' : ''}>${esc(item.title)}</button></h2>
          <p class="meta">${item.generated === 'court' ? 'Court record, model-generated · ' : ''}${esc(cap(item.kind))} · ${esc(item.project || 'No project')} · ${plural(item.versions.length, 'version')} · Added ${time(first?.at)} by ${esc(first?.by ?? 'Unknown')}</p>
          <p class="meta">Depends on ${item.dependencies.length} · Used by ${usedBy}</p>
          <div class="row-actions">${status(statusValue)}</div>
        </div>
        <div class="row-actions"><button class="button quiet" data-action="versions:${esc(item.id)}">${icon('history')}Versions<span class="visually-hidden"> of ${esc(item.title)}</span></button>${canWrite() ? `<button class="button quiet" data-action="ingest:${esc(item.id)}">${icon('plus')}New version<span class="visually-hidden"> of ${esc(item.title)}</span></button>` : ''}</div>
      </article>`;
    }).join('')}</div></section>
    ${recordPane()}
    </div>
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
  const ruling = entry.generated === 'court'
    ? `<p class="meta">Court record · written by AI roles, not independently verified${entry.court?.simulated ? ' · simulated' : ''}${state.court?.available && entry.court?.caseId ? ` · <a href="#court/${encodeURIComponent(entry.court?.caseId ?? '')}/verdict">${esc(cap(String(entry.court?.decision ?? '').toLowerCase().replace(/_/g, ' ')))}: open case</a>` : ''}</p>` : '';
  return `<article class="citation">${kind}${ruling}<div class="row-actions">${released ? tag('Approved disclosure', 'share-2') : entry.number ? tag(`${entry.id ? `[${entry.id}] ` : ''}v${entry.number}`) : ''}${entry.underReview ? status('review required') : ''}${entry.current === false ? status(entry.versionStatus) : ''}</div>
  <blockquote>${esc(entry.quote)}</blockquote>${button(entry.title, action, 'book-open', 'quiet')}</article>`;
}

function adaptionTechnical(adaption) {
  return inspector([
    ['Provider', adaption.provider],
    ['Model', adaption.model],
    ['Latency', Number.isFinite(adaption.latencyMs) ? `${adaption.latencyMs} ms` : undefined],
    ['Input tokens', adaption.usage?.inputTokens],
    ['Output tokens', adaption.usage?.outputTokens],
    ['Total tokens', adaption.usage?.totalTokens],
    ['Unavailable reason', adaption.status === 'unavailable' ? adaption.reason : undefined],
  ]);
}

function adaptionOutcome(adaption, citations = []) {
  const byId = new Map(citations.map((entry) => [entry.id, entry]));
  if (adaption.status === 'generated') {
    const statements = adaption.statements.map((statement) => `<li>${esc(statement.text)} <span class="citation-markers">${statement.citations.map((id) => {
      const entry = byId.get(id);
      const label = `[${id}]`;
      if (!entry) return `<span class="citation-marker">${esc(label)}</span>`;
      const action = entry.scope === 'released' ? `package:${entry.sourceId}`
        : `evidence:${entry.sourceId}:${entry.versionId}:${entry.start ?? ''}:${entry.end ?? ''}`;
      return `<button class="citation-marker" data-action="${esc(action)}" aria-label="Open evidence ${esc(id)}">${esc(label)}</button>`;
    }).join(' ')}</span></li>`).join('');
    return `<div class="adaption-answer"><h3>Answer from Adaption</h3>
      <ul class="adaption-statements">${statements}</ul>
      <p class="adaption-uncertainty"><strong>Uncertainty</strong> ${esc(adaption.uncertainty || 'The model did not state its uncertainty.')}</p>
      ${adaptionTechnical(adaption)}</div>`;
  }
  if (adaption.status === 'abstained') {
    return `<div class="adaption-answer">${notice('info', 'Adaption declined to answer', adaption.uncertainty || 'The evidence did not support a reliable answer.')}${adaptionTechnical(adaption)}</div>`;
  }
  const reasons = {
    timeout: 'The model request timed out.', auth: 'The provider rejected the configured credential.',
    rate_limit: 'The provider rate-limited the request.', provider_error: 'The provider returned an error.',
    invalid_output: 'The provider output failed validation.',
  };
  return `<div class="adaption-answer">${notice('warning', 'Adaption unavailable',
    `${reasons[adaption.reason] ?? 'No usable model response was returned.'} The passages below are quoted from records; any marked as a Court record were written by AI roles.`)}${adaptionTechnical(adaption)}</div>`;
}

function adaptionEvidence(citations = []) {
  if (!citations.length) return '';
  return `<h3>Supporting evidence</h3><p class="hint">Extractive passages from your authorized scope. ${citations.some((item) => item.generated) ? 'Passages marked as Court records were written by AI roles.' : 'No model wrote this text.'}</p><div class="citations">${citations.map(citationItem).join('')}</div>`;
}

function askAnswer() {
  const cites = response.citations ?? [];
  if (response.adaption) return `${adaptionOutcome(response.adaption, cites)}${adaptionEvidence(cites)}`;
  if (response.mode === 'abstained') {
    if (askedReleased) {
      const previouslyShown = releasedQuestionsShown.has(normalizeQuestion(question));
      const detail = previouslyShown
        ? 'The approved package shown earlier for this question is no longer available.'
        : (response.answer && response.answer !== 'I could not find enough evidence for this question in the selected scope.'
          ? response.answer
          : 'Only approved delivery facts available to your department can appear here.');
      return `<div class="notice notice-info">${icon('circle-help')}<div><strong>No approved package currently answers this</strong><p>${esc(detail)}</p></div></div>`;
    }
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

// Questions the synthetic demo records answer; a click runs the ordinary search.
function sampleQuestions(scope) {
  if (!state.prism) return ['What is the current production retry limit?'];
  if (scope === 'released') return ['What is the BRACKET-12 delivery delay?'];
  return ['What is the BRACKET-12 delivery delay?', 'What is the BRACKET-12 delivery lead time from purchase order?',
    'What is the negotiated BRACKET-12 price per unit?', 'How many weeks after the purchase order is the receiving bay booked?'];
}

function askView() {
  const askScope = !canWrite() || (response && askedReleased) ? 'released' : 'vault';
  return `${heading('Ask Nexus', 'Search recorded sources. Results are quoted evidence you can open.')}
  <div class="page ask-split"><div class="ask-main">
    <section class="panel ask-panel"><form data-form="ask">
      <div class="field"><label for="question">Your question</label><textarea id="question" name="query" required maxlength="1000" placeholder="${state.prism ? 'What is the BRACKET-12 delivery delay?' : 'What is the current production retry limit?'}"></textarea></div>
      ${state.prism ? `<div class="field"><label for="ask-scope">Search scope</label><select id="ask-scope" name="scope"><option value="vault" ${askScope === 'vault' ? 'selected' : ''}>My departmental vault</option><option value="released" ${askScope === 'released' ? 'selected' : ''}>Approved delivery packages</option></select></div><p class="hint">Approved packages cover delivery facts only. Historical versions apply to your vault.</p>` : ''}
      <div class="row-actions ask-controls"><label class="check"><input type="checkbox" name="history"${askScope === 'released' ? ' disabled' : ''}> Include historical versions</label>${state.model ? `<label class="check"><input type="checkbox" name="model"> Use ${esc(state.model)}</label>` : ''}${state.adaption ? `<label class="check"><input type="checkbox" name="adaption"> Explain with Adaption (${esc(state.adaption.model)})</label>` : ''}<button class="button primary">${icon('search')} Search evidence</button></div>${state.adaption ? '<p class="hint">Explain with Adaption sends your question and the matched passages to Adaption, an outside AI service. Use made-up text only.</p>' : ''}
      <p class="meta" role="status" data-busy="Searching evidence…"></p>
    </form>
    <div class="ask-samples" role="group" aria-label="Sample questions"><p class="meta">Or try a sample question</p>${sampleQuestions(askScope)
      .map((sample) => `<button type="button" class="button" data-action="sample:${esc(sample)}">${esc(sample)}</button>`).join('')}</div></section>
    ${response
      ? `<section class="panel answer"><h2>${esc(question)}</h2>${askAnswer()}
        <div class="row-actions">${askedReleased ? '' : '<p class="hint">A short follow-up question may also use this one.</p>'}<button class="button quiet" data-action="new-question">Start over</button></div></section>`
      : empty('No search yet', {
        purpose: 'Ask Nexus retrieves exact passages from recorded sources without inventing answers.',
        reason: 'You have not run a search in this session yet.',
        nextAction: 'Enter a question above and choose Search evidence.',
        outcome: 'Quoted passages appear here with links to open the full record.',
        kind: 'general',
      })}
  </div>
  <aside class="section-block ask-scope-note" aria-labelledby="scope-note-title"><h2 id="scope-note-title">What gets searched</h2>
    <p>Results quote sources recorded in your vault. Historical versions are searched only when you include them.</p>
    ${state.prism ? '<p>Approved packages hold only released delivery facts. The two scopes are searched separately.</p>' : ''}
  </aside></div>`;
}

const USABLE_RELEASE_STATUSES = new Set(['active', 'confirmed valid', 'updated']);

function releaseLabel(record) {
  const title = source(record.sourceId)?.title
    ?? prismView?.sources?.find((entry) => entry.id === record.sourceId)?.title
    ?? record.sourceId;
  const component = record.fields?.component ? `${record.fields.component}, ` : '';
  return `${title} → ${deptName(record.recipientDepartment)} (${component}${record.status})`;
}

// Mirrors reconcileDisclosures() in src/prism.js for open releases of the caller's vault.
function releaseChangesOnApproval(change, actions = null) {
  if (!state?.prism || !Array.isArray(prismView?.outgoing)) return { willInvalidate: [], mayInvalidate: [] };
  const openReleases = prismView.outgoing.filter((record) => record.status === 'pending' || record.status === 'approved');
  const affectedIds = new Set((change.affected ?? []).map((hit) => hit.sourceId));
  const willInvalidate = [];
  const mayInvalidate = [];
  for (const record of openReleases) {
    const item = source(record.sourceId);
    if (!item) {
      willInvalidate.push(record);
      continue;
    }
    if (record.sourceId === change.sourceId) {
      const proposed = version(item, change.proposed);
      if (!proposed || proposed.id !== record.versionId || proposed.hash !== record.versionHash) {
        willInvalidate.push(record);
      }
      continue;
    }
    const current = version(item);
    const currentlyUnchanged = Boolean(current) && USABLE_RELEASE_STATUSES.has(item.status)
      && current.id === record.versionId && current.hash === record.versionHash;
    if (!currentlyUnchanged) {
      willInvalidate.push(record);
      continue;
    }
    if (affectedIds.has(record.sourceId)) {
      const disposition = actions?.[record.sourceId];
      if (!disposition) {
        mayInvalidate.push(record);
      } else if (disposition === 'updated' || !USABLE_RELEASE_STATUSES.has(disposition)) {
        willInvalidate.push(record);
      }
    }
  }
  return { willInvalidate, mayInvalidate };
}

function renderInvalidationNotice(willInvalidate, mayInvalidate = [], title = 'Release impact') {
  if (!willInvalidate.length && !mayInvalidate.length) return '';
  const parts = [];
  if (willInvalidate.length) {
    parts.push(`<p>Approving this Memory PR will invalidate ${plural(willInvalidate.length, 'release')} in your vault:</p>
      <ul class="invalidation-list">${willInvalidate.map((record) => `<li>${esc(releaseLabel(record))}</li>`).join('')}</ul>`);
  }
  if (mayInvalidate.length) {
    parts.push(`<p>${plural(mayInvalidate.length, 'release')} on affected records will also be invalidated unless marked Confirmed valid:</p>
      <ul class="invalidation-list">${mayInvalidate.map((record) => `<li>${esc(releaseLabel(record))}</li>`).join('')}</ul>`);
  }
  return `<div class="notice notice-warning">${icon('triangle-alert')}<div><strong>${esc(title)}</strong>${parts.join('')}</div></div>`;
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
  const removed = delta.removed ?? [];
  const added = delta.added ?? [];
  // Pair sentences in order so changed words can be marked inside each pair.
  const marked = { removed: removed.map((entry) => esc(entry.quote)), added: added.map((entry) => esc(entry.quote)) };
  for (let index = 0; index < Math.min(removed.length, added.length); index += 1) {
    [marked.removed[index], marked.added[index]] = markChangedWords(removed[index].quote, added[index].quote);
  }
  const showDiff = (entries, html, itemVersion, label, glyph, cls, ariaLabel) => {
    const first = entries[0];
    const suffix = first ? `:${first.start ?? ''}:${first.end ?? ''}` : '';
    return `<div class="diff-side ${cls}"><h4>${icon(glyph)}${label} · v${itemVersion.number}</h4>${entries.length ? html.map((quote) => `<blockquote>${quote}</blockquote>`).join('') : '<p>No sentence additions or removals.</p>'}${button('Open full source', `evidence:${item.id}:${itemVersion.id}${suffix}`, 'book-open', 'quiet', ariaLabel)}</div>`;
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
          const pathNode = source(id);
          if (!pathNode) return '<li>Unavailable record</li>';
          const pinned = hop === 0 ? change.base : affected.find((entry) => entry.sourceId === id)?.base;
          return `<li>${hop ? icon('chevron-right') : ''}${button(pathNode.title, `evidence:${id}:${pinned ?? pathNode.current}`, kindIcon(pathNode.kind), 'quiet', `Open ${pathNode.title} in path for ${target.title}`)}</li>`;
        }).join('')}</ol>
        <p>${hit.path.length === 2 ? 'This record depends directly on the changed source.' : 'This record depends on a linked record downstream of the changed source.'}</p>
        ${version(target, hit.base) ? `<blockquote>${esc(version(target, hit.base).text)}</blockquote>` : ''}
        ${button('Open affected evidence', `evidence:${target.id}:${hit.base}`, 'book-open', 'quiet', `Open affected evidence for ${target.title}`)}
        ${hit.appliedVersion ? button('Open revised version', `evidence:${target.id}:${hit.appliedVersion}`, 'book-open', 'quiet', `Open revised version for ${target.title}`) : ''}
      </div>
    </details></li>`;
  };
  const pendingReview = change.status === 'review required';
  const reach = affected.length
    ? `<section class="ci-step ci-reach" aria-labelledby="reach-${esc(change.id)}">
        <h3 id="reach-${esc(change.id)}"><span class="ci-step-num" aria-hidden="true">2</span>${pendingReview ? 'Therefore these records need review' : 'Records this change reached'}</h3>
        <p>${plural(affected.length, 'record')} linked: ${direct} directly, ${affected.length - direct} through another record.</p>
        ${incomplete ? notice('warning', 'Analysis incomplete', 'Part of a stored path refers to a record that is no longer available.') : ''}
        ${lineageArt(change, source)}
        <p class="hint">Covers dependency links people recorded, one shortest path per record. Anything that relies on this source without a recorded link is not listed.</p>
      </section>`
    : `<section class="ci-step ci-reach"><h3><span class="ci-step-num" aria-hidden="true">2</span>What depends on it</h3>
        ${delta.kind === 'formatting' ? '<p>A formatting change does not reach linked records.</p>' : '<p>No recorded links point to this source, so no other record needs review.</p>'}
        <p class="hint">Anything that relies on this source without a recorded link is not listed.</p></section>`;
  const details = affected.length
    ? `<section class="ci-records"><h3>Each affected record</h3>
        <div class="impact-root">${icon('file-text')}<span>From <strong>${esc(item.title)}</strong></span></div>
        <ol class="trace">${affected.map(node).join('')}</ol></section>`
    : '';
  const decision = change.reviewedBy
    ? `<div class="review-note">${status(change.status)}<p><strong>${esc(change.reviewedBy)}</strong> · ${time(change.reviewedAt)}</p><p>${esc(change.note)}</p></div>`
    : state.role !== 'reviewer'
      ? '<p>A workspace reviewer can resolve this request.</p>'
      : `<p>Approving makes v${after.number} current and records your decision for each affected record. Rejecting keeps v${before.number} current. Both versions are kept.</p>
        ${change.by === state.actor ? '<p>You proposed this change, so another reviewer must approve it. You can still reject it.</p>' : ''}
        <div class="row-actions">${button('Review Memory PR', `review:${change.id}`, 'git-pull-request', 'primary')}</div>
        ${isReview ? '<p class="hint">To ask for changes, reject with a rationale. The proposer can then submit a new version.</p>' : ''}`;
  const explained = !isReview && state.adaption && explanation?.changeId === change.id
    ? `${adaptionOutcome(explanation.result.adaption, explanation.result.citations ?? [])}${adaptionEvidence(explanation.result.citations ?? [])}` : '';
  const explain = !isReview && state.adaption
    ? `<section class="explain-block"><div class="section-head"><div><h3>Impact explanation</h3><p class="hint">This sends the changed passages and affected records shown here to Adaption, an outside AI service. Use made-up text only.</p></div>${button('Explain impact with Adaption', `explain-impact:${change.id}`, 'sparkles')}</div>${explained}</section>` : '';
  const releaseImpact = pendingReview
    ? (() => {
      const { willInvalidate, mayInvalidate } = releaseChangesOnApproval(change);
      return renderInvalidationNotice(willInvalidate, mayInvalidate, 'Releases affected by approval');
    })()
    : '';
  const decisionStep = `<section class="ci-step ci-decide"><h3>${isReview ? '' : '<span class="ci-step-num" aria-hidden="true">3</span>'}${change.reviewedBy ? 'Decision' : 'Review'}</h3>${decision}</section>`;
  return `<section class="change-detail">
    <header class="version-header">
      <div class="version-title">
        <h2>${esc(item.title)}</h2>
        <p class="version-line"><span class="version-from">Version ${before.number}</span><span class="version-arrow" aria-hidden="true">→</span><span class="version-to">Version ${after.number}</span><span class="visually-hidden">proposed</span></p>
        <p class="meta">Proposed ${time(change.at)} by ${esc(change.by)} · ${esc(cap(item.kind))}${item.project ? ` · ${esc(item.project)}` : ''}</p>
      </div>
      ${status(change.status)}
    </header>
    ${releaseImpact}
    ${isReview ? decisionStep : ''}
    <section class="ci-step ci-what">
      <h3><span class="ci-step-num" aria-hidden="true">1</span>This changed</h3>
      <div class="diff">${showDiff(removed, marked.removed, before, 'Previous evidence', 'history', 'diff-old', `Open full previous source for ${item.title}`)}${showDiff(added, marked.added, after, 'Proposed evidence', 'plus', 'diff-new', `Open full proposed source for ${item.title}`)}</div>
      ${removed.length && added.length ? '<p class="meta diff-key"><del class="word-out">Struck</del> words were removed; <ins class="word-in">underlined</ins> words were added.</p>' : ''}
      ${diffDescription ? `<p class="meta">${esc(diffDescription)}</p>` : ''}
    </section>
    ${reach}
    ${isReview ? '' : decisionStep}
    ${details}
    ${explain}
    ${inspector([['Change ID', change.id], ['Base version ID', change.base], ['Proposed version ID', change.proposed], ['Base SHA-256', before.hash], ['Proposed SHA-256', after.hash], ['Change type', delta.kind]])}
  </section>`;
}

function changesView(isReview) {
  const entry = state.changes.find((change) => change.id === selectedChange) ?? state.changes[0];
  return `${heading(isReview ? 'Memory PR' : 'Knowledge CI', isReview ? 'Decide whether a proposed version becomes current.' : 'See what changed in a source and which records rely on it through recorded links.', state.demo && !pending().length ? button('Simulate policy update', 'propose', 'git-branch') : '')}
  <div class="page">${entry ? `<div class="change-layout">
    <aside class="section-block change-list" aria-label="Source changes"><h2>${isReview ? 'Review queue' : 'Source changes'}</h2>${state.changes.map((change) => `<button class="change-pick" data-action="select:${change.id}" aria-current="${entry.id === change.id}"><strong>${esc(source(change.sourceId)?.title ?? 'Unavailable record')}</strong><span class="meta">${plural(change.affected?.length ?? 0, 'affected record')}</span>${status(change.status)}</button>`).join('')}</aside>
    ${changePanel(entry, isReview)}
  </div>` : canWrite()
    ? empty('No source changes yet', {
      purpose: 'Knowledge CI and Memory PR trace how a proposed source version affects dependent records.',
      reason: 'No new source versions have been proposed yet.',
      nextAction: state.sources.length ? 'Open Knowledge Library and choose New version on a source.' : 'Add a source in Knowledge Library first, then propose a new version.',
      outcome: 'Changed passages and affected dependency paths appear here for human review.',
      actionHtml: state.demo ? button('Simulate policy update', 'propose', 'git-branch', 'primary') : link('Open Knowledge Library', 'library'),
      kind: 'review',
    })
    : empty('No source changes', {
      purpose: 'Proposed versions and impact traces in your department appear here.',
      reason: 'No changes have been proposed in this vault yet.',
      nextAction: 'Contributors in your department propose source updates for reviewer approval.',
      outcome: 'Resolved and open reviews will appear in this list.',
      kind: 'review',
    })}</div>`;
}

function preflight() {
  return `${heading('Decision Preflight', 'Gather related evidence and open reviews before you propose. This does not approve or reject anything.')}
  <div class="page">
    <section class="panel"><form data-form="preflight">
      <div class="field"><label for="proposed">Proposed decision</label><textarea id="proposed" name="proposed" required maxlength="1000" placeholder="Keep five retries for the next production rollout.">${esc(proposal)}</textarea></div>
      <div class="row-actions"><button class="button primary">${icon('shield-check')} Check proposal</button></div>
      <p class="meta" role="status" data-busy="Checking evidence…"></p>
    </form></section>
    ${brief ? `<section class="section-block"><h2>Evidence briefing</h2>
      ${notice('info', 'Not an approval', 'This is a search of recorded evidence. Decisions stay with people.')}
      <h3>Open reviews</h3>
      ${brief.open.length ? `<div class="row-actions">${brief.open.map((item) => button(item.title, `change:${item.id}`, 'workflow')).join('')}</div>` : '<p>No open reviews matched the retrieved evidence.</p>'}
      <h3>Precedents and supporting evidence</h3>
      ${brief.evidence.length ? `<div class="citations">${brief.evidence.map(citationItem).join('')}</div>` : empty('No matching evidence', {
        purpose: 'Decision Preflight surfaces existing evidence and open reviews related to a proposed decision.',
        reason: 'Nothing recorded in this vault matched the terms in your proposal.',
        nextAction: 'Refine your wording or add relevant source evidence in Knowledge Library.',
        outcome: 'That nothing matched does not mean the proposal is safe.',
        kind: 'general',
      })}
      <h3>Questions for reviewers</h3><p>Which cited conditions apply to this proposal? Are relevant records missing or under review?</p>
    </section>` : ''}
  </div>`;
}

function radarView() {
  return `${heading('ECHO Radar', 'Past incidents from another project that may relate to a current issue.')}
  <div class="page">
    <section class="section-block">${state.discoveries.length ? state.discoveries.map((item) => radarCard(item)).join('') : empty('No matches yet', {
      purpose: 'ECHO Radar compares current issues with historical incidents across projects in your vault.',
      reason: 'No incident and issue from different projects share enough terms yet.',
      nextAction: canWrite() ? 'Add incident or issue records in Knowledge Library as they occur.' : 'New discoveries appear automatically when matching records exist.',
      outcome: 'Candidate matches are presented side by side for human judgement.',
      actionHtml: canWrite() ? button('Add source', 'ingest', 'plus') : '',
      kind: 'radar',
    })}</section>
    ${state.prism ? '<p class="hint">Matches against approved packages are in the sharing workspace. <a href="#prism">Manage departmental sharing</a></p>' : ''}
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
    ${state.events.length ? `<section class="section-block filters-bar fold">
      ${foldToggle('Filters')}
      <div class="filters">
        <div class="field fold-body"><label for="filter-category">Filter by activity</label><select id="filter-category" data-filter="category"><option value="">All</option>${categories.map((category) => `<option value="${esc(category)}">${esc(CATEGORY_LABELS[category] ?? cap(category))}</option>`).join('')}</select></div>
        <div class="field fold-body"><label for="filter-record">Filter by record</label><select id="filter-record" data-filter="record"><option value="">All</option>${records.map((record) => `<option value="${esc(record)}">${esc(record)}</option>`).join('')}</select></div>
        <div class="field fold-body"><label for="filter-person">Filter by person</label><select id="filter-person" data-filter="person"><option value="">All</option>${people.map((person) => `<option value="${esc(person)}">${esc(person)}</option>`).join('')}</select></div>
      </div>
      <p class="meta" role="status" data-count>Showing ${state.events.length} of ${state.events.length}</p>
      <div class="empty" data-none hidden><strong>No events match these filters.</strong> <button class="button" data-action="clear-filters">Clear filters</button></div>
    </section>
    ${groups.map((group) => `<section class="section-block day" data-group><h2>${esc(group.key)}</h2><ol class="events spine-events">${group.events.map((event) => eventRow(event, true)).join('')}</ol></section>`).join('')}` : empty('No recorded activity', {
      purpose: 'Knowledge Timeline records every source addition, change review, and Radar decision.',
      reason: 'No events have been recorded in this vault yet.',
      nextAction: canWrite() ? 'Add a source or review a proposal to start the audit trail.' : 'Recorded activity appears here as contributors update the vault.',
      outcome: 'Events are grouped chronologically by day.',
      kind: 'general',
    })}
  </div>`;
}

function prismSkeleton() {
  return `<div class="prism-skeleton" role="status" aria-label="Loading departmental sharing">
    <div class="skeleton-head">
      <div class="skeleton-bar skeleton-title"></div>
      <div class="skeleton-bar skeleton-sub"></div>
    </div>
    <p class="meta">Loading departmental sharing…</p>
    <div class="skeleton-grid">
      <div class="skeleton-block"></div>
      <div class="skeleton-block"></div>
    </div>
  </div>`;
}

function render() {
  if (!state) return;
  const page = selectedPage();
  const label = pageNames().find(([id]) => id === page)[1];
  const current = sectionOf(page);
  const count = pending().length;
  const primaryLink = ([id, name]) => `<a href="#${id}" ${id === page ? 'aria-current="page"' : ''}><span class="nav-text">${name}</span></a>`;
  // A destination link opens its first page, or stays on the current page when already there.
  const sectionLink = ([name, entries]) => {
    const here = current?.[0] === name;
    const badge = name === 'Memory' && count ? ` <small class="nav-count">${count}<span class="visually-hidden"> open ${count === 1 ? 'review' : 'reviews'}</span></small>` : '';
    return `<a href="#${here ? page : entries[0][0]}" ${here ? 'aria-current="true"' : ''}><span class="nav-text">${name}</span>${badge}</a>`;
  };
  const subnav = current ? `<nav class="subnav" aria-label="${current[0]} pages"><ul>${current[1].map(([id, name]) => `<li><a href="#${id}" ${id === page ? 'aria-current="page"' : ''}>${name}${id === 'reviews' && count ? ` <small class="nav-count">${count}<span class="visually-hidden"> open</span></small>` : ''}</a></li>`).join('')}</ul></nav>` : '';
  document.title = `${label} · Neural Nexus`;
  const views = {
    overview, library: () => library(), ask: askView, decisions: () => library(true),
    radar: radarView, ci: () => changesView(false), reviews: () => changesView(true), preflight,
    prism: () => `<div id="prism-workspace">${prismSkeleton()}</div>`,
    court: () => renderCourtView(state, location.hash),
    timeline: timelineView,
  };
  root.innerHTML = `<div class="layout">
    <header class="topbar">
      <a href="#overview" class="brand"><span class="brand-mark">${icon('network')}</span><span class="brand-name">Neural Nexus</span></a>
      <nav class="primary-nav" aria-label="Workspace navigation">${primaryLink(briefingLink)}${sections.map(sectionLink).join('')}${state.prism ? primaryLink(sharingLink) : ''}${state.court?.available ? primaryLink(courtLink) : ''}</nav>
      <div class="workspace-tools">
        <div class="identity"><strong>${esc(state.identityTitle ?? state.actor)}</strong><span>${esc(ROLE_LABELS[state.role] ?? state.role)}</span></div>
        ${canWrite() ? `<button class="button topbar-add" data-action="${page === 'decisions' ? 'ingest-decision' : 'ingest'}">${icon('plus')}<span class="label-text">Add source</span></button>` : ''}
        ${state.demo ? '' : `<button class="button quiet signout" data-action="logout">${icon('log-out')}<span class="label-text">Sign out${state.session ? '<span class="signout-extra"> · switch identity</span>' : ''}</span></button>`}
      </div>
    </header>
    <div class="context"><span>${workspaceLabel()}</span>${state.department ? dept(state.department) : ''}</div>
    <main id="main" tabindex="-1">${subnav}${views[page]()}</main>
    <footer><span>Neural Nexus</span><span>TRIVORA · Project Echo</span></footer>
  </div>`;
  revealCurrentTab();
  if (page === 'prism') void loadPrism();
  if (page === 'court') void mountCourt({ state, hash: location.hash, api, identity: session });
}

// On a narrow screen the tab row scrolls sideways; bring the current tab into view
// without moving the page vertically.
function revealCurrentTab() {
  const list = root.querySelector('.subnav ul');
  const tab = list?.querySelector('[aria-current="page"]');
  if (!tab) return;
  const start = tab.parentElement.offsetLeft - list.offsetLeft;
  const end = start + tab.parentElement.offsetWidth;
  // Centred, so the tabs on either side show that the row scrolls.
  if (start < list.scrollLeft || end > list.scrollLeft + list.clientWidth) list.scrollLeft = Math.max(0, (start + end - list.clientWidth) / 2);
}

async function loadPrism(identity = session, refresh = false) {
  const target = document.querySelector('#prism-workspace');
  if (!target) return;
  const actor = { id: state.actor, department: state.department, role: state.role };
  const read = ++prismRead;
  if (!refresh && !target.querySelector('[data-live-release]')) {
    target.innerHTML = prismSkeleton();
  }
  const requestSignal = AbortSignal.any([identity.signal, AbortSignal.timeout(15_000)]);
  try {
    const view = await api(`prism?purpose=${deliveryPurpose}`, { identity, signal: requestSignal });
    if (!target.isConnected || read !== prismRead) return;
    prismView = view;
    const html = renderPrism({ actor, state: view, vault: state, formOpen: proposeOpen });
    if (!refresh || !target.querySelector('[data-live-release]')) {
      target.innerHTML = html;
    } else {
      const template = document.createElement('template');
      template.innerHTML = html;
      for (const update of template.content.querySelectorAll('[data-live-release]')) {
        const current = target.querySelector(`[data-live-release="${update.dataset.liveRelease}"]`);
        // Keep keyboard focus when neither the release nor the recommendation changed.
        if (current) carryFolds(current, update);
        if (current && current.innerHTML !== update.innerHTML) current.replaceWith(update);
      }
    }
  } catch (error) {
    if (identity.signal.aborted || !target.isConnected || read !== prismRead) return;
    const message = error.name === 'TimeoutError'
      ? 'Departmental sharing timed out before responding. Retry to reload.'
      : error.message;
    const live = refresh ? target.querySelectorAll('[data-live-release]') : [];
    if (live.length) {
      for (const section of live) section.innerHTML = `<p role="alert">Releases could not be refreshed. ${esc(message)}</p>`;
      return;
    }
    target.innerHTML = `<div class="notice notice-danger" role="alert">${icon('triangle-alert')}<div><strong>Departmental sharing unavailable</strong><p>${esc(message)}</p></div></div><div class="row-actions"><button class="button primary" data-action="refresh-prism">Retry</button></div>`;
  }
}

const briefingReleases = () => JSON.stringify([prismView?.outgoing ?? [], prismView?.incoming ?? []]);

async function refreshVisibleReleases() {
  if (!state?.prism || document.hidden) return;
  if (selectedPage() === 'prism') void loadPrism(session, true);
  else if (selectedPage() === 'overview') {
    // The Briefing shows both directions, so a revoked incoming release must leave it too.
    const before = briefingReleases();
    void syncPrismView(session).then(() => {
      if (selectedPage() === 'overview' && briefingReleases() !== before) render();
    }).catch(() => {});
  }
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
    ${item.generated === 'court' ? notice('warning', 'Court record', 'Model-generated and not independently verified. It cannot be edited.') : ''}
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

function selectedDispositions(form) {
  return Object.fromEntries([...form.querySelectorAll('fieldset[data-hit] select')].map((select) => [select.closest('fieldset').dataset.hit, select.value]));
}

function updateReviewInvalidations(form) {
  const slot = form.querySelector('.review-invalidations');
  if (!slot) return;
  const change = state.changes.find((entry) => entry.id === form.dataset.id);
  if (!change || change.by === state.actor) {
    slot.hidden = true;
    slot.replaceChildren();
    return;
  }
  const { willInvalidate, mayInvalidate } = releaseChangesOnApproval(change, selectedDispositions(form));
  const markup = renderInvalidationNotice(willInvalidate, mayInvalidate, 'Releases affected by approval');
  slot.innerHTML = markup;
  slot.hidden = !markup;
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
      <label>Disposition<select name="status:${esc(item.id)}"><option value="">Select a disposition</option>${opts.filter((option) => option !== 'updated' || !item.generated).map((option) => `<option value="${esc(option)}">${esc(cap(option))}</option>`).join('')}</select></label>
      <label class="revision" hidden>Revised guidance<textarea name="text:${esc(item.id)}" maxlength="48000" rows="4">${esc(version(item, hit.base)?.text ?? '')}</textarea></label></fieldset>`;
    }).join('')}
    <label>Review rationale<textarea name="note" required maxlength="3000" rows="3" placeholder="Record what you verified and why."></textarea></label>
    <div class="review-invalidations" hidden></div>
    <p class="form-error" role="alert"></p>
    <div class="row-actions review-choices">
      ${change.by === state.actor ? '' : `<button class="button primary" name="intent" value="approved">${icon('check')} Approve and apply</button>`}
      <button class="button" name="intent" value="rejected">${icon('x')} Reject proposal</button>
    </div>
    <div class="confirm-step" hidden>
      <p class="confirm-summary"></p>
      <div class="confirm-invalidations" hidden></div>
      <div class="row-actions">
        <button type="button" class="button" data-confirm-back>Back</button>
        <button class="button primary" name="outcome" value="approved">Confirm approval</button>
        <button class="button primary" name="outcome" value="rejected">Confirm rejection</button>
      </div>
    </div>
  </form>`);
  const form = dialog.querySelector('[data-form="review"]');
  if (form) updateReviewInvalidations(form);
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
  const invalidations = step.querySelector('.confirm-invalidations');
  if (invalidations) {
    if (outcome === 'approved') {
      const { willInvalidate } = releaseChangesOnApproval(change, selectedDispositions(form));
      const markup = renderInvalidationNotice(willInvalidate, [], 'Releases invalidated by approval');
      invalidations.innerHTML = markup;
      invalidations.hidden = !markup;
    } else {
      invalidations.hidden = true;
      invalidations.replaceChildren();
    }
  }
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

function navigate(page) {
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
    ${record.reason ? `<p>Reason for sharing: ${esc(record.reason)}</p>` : ''}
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
  const folded = values.filter(([key, value]) => key !== 'q' && value).length;
  const badge = root.querySelector('.filters-bar .fold-count');
  if (badge) badge.textContent = folded ? ` · ${folded} active` : '';
}

function toggleFold(control) {
  const container = control.closest('.fold');
  if (!container) return;
  const open = !container.classList.contains('is-open');
  container.classList.toggle('is-open', open);
  control.setAttribute('aria-expanded', String(open));
}

// A live refresh re-renders a section; keep any phone fold the reader opened.
function carryFolds(from, to) {
  const before = [...from.querySelectorAll('.fold')];
  [...to.querySelectorAll('.fold')].forEach((container, index) => {
    if (!before[index]?.classList.contains('is-open')) return;
    container.classList.add('is-open');
    container.querySelector(':scope > .fold-toggle')?.setAttribute('aria-expanded', 'true');
  });
}

async function act(target, identity) {
  const [action, id, extra, from, to] = target.dataset.action.split(':');
  switch (action) {
    case 'reload': return load(identity);
    case 'refresh-prism': {
      const prismTarget = document.querySelector('#prism-workspace');
      if (prismTarget && !prismTarget.querySelector('[data-live-release]')) {
        prismTarget.innerHTML = prismSkeleton();
      }
      try {
        const updated = await api('state', { identity, signal: AbortSignal.any([identity.signal, AbortSignal.timeout(15_000)]) });
        identity.signal.throwIfAborted();
        state = updated;
        await loadPrism(identity);
        identity.signal.throwIfAborted();
        return document.querySelector('[data-action="refresh-prism"]')?.focus();
      } catch (error) {
        if (identity.signal.aborted) return;
        const message = error.name === 'TimeoutError'
          ? 'Departmental sharing timed out before responding. Retry to reload.'
          : error.message;
        if (prismTarget && !prismTarget.querySelector('[data-live-release]')) {
          prismTarget.innerHTML = `<div class="notice notice-danger" role="alert">${icon('triangle-alert')}<div><strong>Departmental sharing unavailable</strong><p>${esc(message)}</p></div></div><div class="row-actions"><button class="button primary" data-action="refresh-prism">Retry</button></div>`;
          return;
        }
        throw error;
      }
    }
    case 'logout': return signOut();
    case 'signin': return signIn(id);
    case 'retry-signout': return endSession(unconfirmedSignOut);
    case 'record': {
      reading = { id, version: undefined, open: true };
      showRecord();
      root.querySelector('#record-detail')?.focus({ preventScroll: !matchMedia('(max-width: 899px)').matches });
      return;
    }
    case 'record-back': {
      reading.open = false;
      showRecord();
      root.querySelector('.record-open[aria-current="true"]')?.focus();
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
    case 'disclose': {
      const panel = document.getElementById(id);
      if (!panel) return;
      panel.hidden = !panel.hidden;
      target.setAttribute('aria-expanded', String(!panel.hidden));
      if (id === 'propose-panel') proposeOpen = !panel.hidden;
      if (id === 'map-body') { mapOpen = !panel.hidden; target.textContent = mapOpen ? 'Hide map' : 'Show map'; }
      if (!panel.hidden) panel.querySelector('select, input')?.focus();
      return;
    }
    case 'change': selectedChange = id; return navigate('ci');
    case 'select': selectedChange = id; render(); return root.querySelector(`[data-action="select:${id}"]`)?.focus();
    case 'review':
      if (state.prism) {
        await syncPrismView(identity);
        identity.signal.throwIfAborted();
      }
      return reviewDialog(id);
    case 'close': return dialog.close();
    case 'sample': {
      const form = root.querySelector('[data-form="ask"]');
      form.elements.query.value = id;
      return form.requestSubmit();
    }
    case 'new-question':
      evidenceRequests.abort();
      evidenceRequests = new AbortController();
      response = undefined;
      question = '';
      render();
      return document.querySelector('#question')?.focus();
    case 'explain-impact': {
      const signal = AbortSignal.any([identity.signal, evidenceRequests.signal]);
      const result = await api(`changes/${id}/explain`, { method: 'POST', body: {}, identity, signal });
      signal.throwIfAborted();
      explanation = { changeId: id, result };
      if (selectedPage() === 'ci') {
        render();
        document.querySelector(`[data-action="explain-impact:${id}"]`)?.focus({ preventScroll: true });
      }
      return;
    }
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
      resetCourtState();
      askedReleased = false;
      releasedQuestionsShown.clear();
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
});

document.addEventListener('click', async (event) => {
  if (event.target.closest('.skip') && document.querySelector('#main')) {
    event.preventDefault();
    document.querySelector('#main').focus();
    return;
  }
  const fold = event.target.closest('button[data-fold]');
  if (fold) {
    toggleFold(fold);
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
  const courtAction = event.target.closest('button[data-court-action]');
  if (courtAction) {
    const identity = session;
    courtAction.disabled = true;
    try {
      await handleCourtClick(courtAction, { state, api, notify, identity, reload: () => load(identity) });
    } catch (error) {
      if (!identity.signal.aborted && error.name !== 'AbortError') notify(error.message, true);
    } finally {
      courtAction.disabled = false;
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

// Approved packages hold current released facts only, so history applies to the vault scope.
function syncAskScope(form) {
  const history = form?.elements.history;
  if (!history || !form.elements.scope) return;
  const released = form.elements.scope.value === 'released';
  history.disabled = released;
  if (released) history.checked = false;
}

document.addEventListener('change', (event) => {
  if (event.target.id === 'ask-scope') syncAskScope(event.target.form);
  if (event.target.id === 'record-version') {
    reading.version = event.target.value;
    showRecord();
    root.querySelector('#record-version')?.focus();
    return;
  }
  const select = event.target.closest('[data-form="review"] select');
  if (select) {
    const revision = select.closest('fieldset').querySelector('.revision');
    if (revision) revision.hidden = select.value !== 'updated';
  }
  const form = event.target.closest('[data-form="review"]');
  if (form) {
    updateReviewInvalidations(form);
    hideReviewConfirmation(form);
  }
});

document.addEventListener('input', (event) => {
  if (event.target.closest('[data-filter]')) applyFilters();
  const form = event.target.closest('[data-form="review"]');
  if (form) {
    updateReviewInvalidations(form);
    hideReviewConfirmation(form);
  }
});

document.addEventListener('submit', async (event) => {
  const courtForm = event.target.closest('form[data-court-form]');
  if (courtForm) {
    event.preventDefault();
    // A second Enter or click while the first request runs must not register the case twice.
    if (courtForm.dataset.sending) return;
    courtForm.dataset.sending = 'true';
    const identity = session;
    try {
      await handleCourtSubmit(courtForm, { state, api, notify, navigate, identity, reload: () => load(identity) });
    } finally {
      delete courtForm.dataset.sending;
    }
    return;
  }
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
      const { sourceId, recipientDepartment, component, delayDays, scheduleImpact, mitigation, expiresAt, reason } = Object.fromEntries(data);
      const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
      // The form closes once the proposal is recorded; a refused proposal keeps it open.
      proposeOpen = false;
      try {
        await changeDisclosure('prism/disclosures', {
          sourceId, recipientDepartment, purpose: deliveryPurpose, expiresAt: new Date(expiresAt).toISOString(),
          fields: { component, delayDays: Number(delayDays), scheduleImpact, mitigation },
          ...(trimmedReason && { reason: trimmedReason }),
        }, identity);
      } catch (error) {
        if (!identity.signal.aborted) proposeOpen = true;
        throw error;
      }
    } else if (form.dataset.form === 'login') {
      switchIdentity(data.get('token').trim());
      root.innerHTML = '<main id="main" tabindex="-1" class="login"><p role="status">Loading workspace…</p></main>';
      await load(session);
    } else if (form.dataset.form === 'ask') {
      const query = data.get('query').trim();
      const scope = data.get('scope');
      const result = await api('ask', {
        method: 'POST', body: { query, followup: scope === questionScope ? question : '', history: data.has('history'), useModel: data.has('model') || data.has('adaption'), ...(scope === 'released' && { purpose: deliveryPurpose }) }, identity, signal,
      });
      signal.throwIfAborted();
      response = result;
      question = query;
      questionScope = scope;
      askedReleased = scope === 'released';
      if (askedReleased && selectedPage() === 'ask' && result.citations?.some((entry) => entry.scope === 'released')) {
        releasedQuestionsShown.add(normalizeQuestion(query));
      }
      if (selectedPage() === 'ask') {
        render();
        const nextForm = root.querySelector('[data-form="ask"]');
        nextForm.elements.history.checked = data.has('history');
        if (nextForm.elements.scope) nextForm.elements.scope.value = scope;
        syncAskScope(nextForm);
        if (nextForm.elements.model) nextForm.elements.model.checked = data.has('model');
        if (nextForm.elements.adaption) nextForm.elements.adaption.checked = data.has('adaption');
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
addEventListener('hashchange', () => {
  // Each Memory page starts from its own list.
  reading = { id: undefined, version: undefined, open: false };
  render();
  document.querySelector('#main')?.focus({ preventScroll: true });
  if (state?.prism && ['overview', 'ci', 'reviews'].includes(selectedPage())) {
    const before = briefingReleases();
    void syncPrismView(session).then(() => {
      if (['overview', 'ci', 'reviews'].includes(selectedPage()) && briefingReleases() !== before) render();
    }).catch(() => {});
  }
});
root.innerHTML = '<main id="main" tabindex="-1" class="login"><p role="status">Loading workspace…</p></main>';
await load();
