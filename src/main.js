import './style.css';
import benchmark from '../bench/results/summary.json';

import activity from 'lucide-static/icons/activity.svg?raw';
import arrow_right from 'lucide-static/icons/arrow-right.svg?raw';
import book_open from 'lucide-static/icons/book-open.svg?raw';
import check from 'lucide-static/icons/check.svg?raw';
import chevron_right from 'lucide-static/icons/chevron-right.svg?raw';
import database from 'lucide-static/icons/database.svg?raw';
import file_text from 'lucide-static/icons/file-text.svg?raw';
import git_branch from 'lucide-static/icons/git-branch.svg?raw';
import git_pull_request from 'lucide-static/icons/git-pull-request.svg?raw';
import history from 'lucide-static/icons/history.svg?raw';
import layout_dashboard from 'lucide-static/icons/layout-dashboard.svg?raw';
import network from 'lucide-static/icons/network.svg?raw';
import plus from 'lucide-static/icons/plus.svg?raw';
import radar from 'lucide-static/icons/radar.svg?raw';
import search from 'lucide-static/icons/search.svg?raw';
import shield_check from 'lucide-static/icons/shield-check.svg?raw';
import sparkles from 'lucide-static/icons/sparkles.svg?raw';
import upload from 'lucide-static/icons/upload.svg?raw';
import workflow from 'lucide-static/icons/workflow.svg?raw';
import x from 'lucide-static/icons/x.svg?raw';
import menu from 'lucide-static/icons/menu.svg?raw';
const glyphs = { 'activity': activity, 'arrow-right': arrow_right, 'book-open': book_open, 'check': check, 'chevron-right': chevron_right, 'database': database, 'file-text': file_text, 'git-branch': git_branch, 'git-pull-request': git_pull_request, 'history': history, 'layout-dashboard': layout_dashboard, 'network': network, 'plus': plus, 'radar': radar, 'search': search, 'shield-check': shield_check, 'sparkles': sparkles, 'upload': upload, 'workflow': workflow, 'x': x, 'menu': menu };
const icon = (name) => `<span class="icon" aria-hidden="true">${glyphs[name] ?? ''}</span>`;
const esc = (text = '') => String(text ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const nav = [
  ['overview', 'Overview', 'layout-dashboard'], ['library', 'Knowledge Library', 'database'], ['ask', 'Ask Nexus', 'search'],
  ['radar', 'ECHO Radar', 'radar'], ['decisions', 'Decision DNA', 'git-branch'], ['ci', 'Knowledge CI', 'workflow'],
  ['reviews', 'Memory PR', 'git-pull-request'], ['preflight', 'Decision Preflight', 'shield-check'], ['timeline', 'Knowledge Timeline', 'history'],
];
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
let session = new AbortController();
let evidenceRequests = new AbortController();
const selectedPage = () => nav.some(([id]) => id === location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const source = (id) => state.sources.find((entry) => entry.id === id);
const version = (item, id = item?.current) => item?.versions.find((entry) => entry.id === id);
const pending = () => state.changes.filter((entry) => entry.status === 'review required');
const date = (at) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(at));
const pill = (text, tone = '') => `<span class="pill ${tone}">${esc(text)}</span>`;
const button = (label, action, glyph, css = '') => `<button class="button ${css}" data-action="${action}">${glyph ? icon(glyph) : ''}${esc(label)}</button>`;
const link = (label, page, css = '') => `<a class="button ${css}" href="#${page}">${esc(label)} ${icon('arrow-right')}</a>`;
const empty = (label) => `<div class="empty">${esc(label)}</div>`;
const status = (text) => pill(text, text === 'review required' ? 'amber' : ['approved', 'active', 'updated'].includes(text) ? 'green' : '');
const kindIcon = (kind) => ({ policy: 'shield-check', decision: 'git-branch', runbook: 'book-open', project: 'network', incident: 'activity', issue: 'activity' }[kind] ?? 'file-text');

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

function showSignIn(message = '') {
  root.innerHTML = `<main class="login"><div class="panel"><div class="brand-mark">${icon('network')}</div><h1>Neural Nexus</h1><p>Enter your workspace access token to continue.</p>
    <form data-form="login"><label>Access token<input type="password" name="token" required autocomplete="off"></label><button class="button primary">Open workspace</button><p class="form-error" role="alert">${esc(message)}</p></form></div></main>`;
}

async function api(path, options = {}) {
  const { body, method = 'GET', identity = session, signal = identity.signal } = options;
  identity.signal.throwIfAborted();
  signal.throwIfAborted();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method !== 'GET') headers['X-Nexus-Request'] = '1';
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const result = await fetch(`api/${path}`, {
    method, headers, cache: 'no-store', signal,
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  identity.signal.throwIfAborted();
  signal.throwIfAborted();
  if (result.status === 401) {
    const message = token ? 'Access token rejected or expired.' : '';
    switchIdentity('');
    showSignIn(message);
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
  toast.textContent = message;
  toast.className = bad ? 'visible bad' : 'visible';
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.className = '', 4500);
}

async function load(identity = session) {
  try {
    const updated = await api('state', { identity });
    identity.signal.throwIfAborted();
    state = updated;
    render();
    return true;
  } catch (error) {
    if (identity.signal.aborted) return false;
    state = undefined;
    root.innerHTML = `<main class="login"><div class="panel"><h1>Workspace unavailable</h1><p>${esc(error.message)}</p>${button('Retry', 'reload', 'arrow-right')}</div></main>`;
    return false;
  }
}

function heading(kicker, title, subtitle, action = '') {
  return `<div class="page-heading"><div><div class="eyebrow">${esc(kicker)}</div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${action}</div>`;
}

function metric(label, amount, detail, glyph, tone) {
  return `<div class="stat panel"><div class="stat-head"><span>${esc(label)}</span><div class="tile-icon ${tone}">${icon(glyph)}</div></div><strong>${amount}</strong><small>${esc(detail)}</small></div>`;
}

function radarCard(item, compact = false) {
  const incident = source(item.incident);
  const issue = source(item.issue);
  return `<article class="radar-card">
    <div class="radar-top"><div class="tile-icon aqua">${icon('radar')}</div><div>${pill(`${incident.project} → ${issue.project}`, 'aqua')}<h3>${esc(incident.title)}</h3></div></div>
    <p>Shared mechanisms or symptoms include ${esc(item.evidence.overlap.join(', '))}.</p>
    <blockquote>${esc(item.solution?.quote ?? item.evidence.quote)}</blockquote>
    ${compact ? '' : `<blockquote>${esc(item.evidence.quote)}</blockquote><p>Check the original incident’s operating conditions before applying the fix to ${esc(issue.project)}.</p>`}
    <div class="row-actions">${button('View incident evidence', `evidence:${incident.id}:${item.incidentVersion}`, 'book-open', 'quiet')}
    ${compact ? '' : item.feedback ? status(item.feedback) : `${button('Useful', `radar:${item.id}:useful`, 'check')}${button('Dismiss', `radar:${item.id}:dismissed`, 'x')}`}</div>
  </article>`;
}

function timelineRows(events) {
  return events.map((event) => `<li class="event"><span class="event-dot"></span><div><strong>${esc(event.action)}</strong><small>${esc(source(event.sourceId)?.title ?? event.actor)} · ${esc(date(event.at))}</small></div>${event.changeId ? button('View', `change:${event.changeId}`, 'chevron-right', 'quiet') : ''}</li>`).join('');
}

function evaluationCard() {
  return `<section class="panel section evaluation"><div class="section-head"><div><h2>Retrieval evaluation</h2><p>${benchmark.questions} authored queries over ${benchmark.documents} synthetic documents.</p></div>${pill('Recall @ 5', 'violet')}</div>
  ${benchmark.systems.map((row) => `<div class="measure"><span>${row.system === 'keyword' ? 'Keyword baseline' : 'Contextual retrieval'}</span>
    <progress value="${row.recallAt5}" max="1" aria-label="${row.system} recall at five"></progress><strong>${(row.recallAt5 * 100).toFixed(1)}%</strong></div>`).join('')}
  <p>Recall is the share of labelled evidence found in the first five excerpts.</p></section>`;
}

function overview() {
  const open = pending();
  const reviews = new Set(open.flatMap((entry) => entry.affected.map((hit) => hit.sourceId))).size;
  const activeDiscoveries = state.discoveries.filter((item) => item.feedback !== 'dismissed');
  const policy = state.sources.find((item) => item.kind === 'policy' && item.title === 'Production retry policy');
  const latest = state.changes.find((item) => item.sourceId === policy?.id);
  const demoAction = state.demo && (!latest || latest.status === 'rejected')
    ? button('Simulate policy update', 'propose', 'git-branch', 'primary') : link(latest ? 'View change impact' : 'Open Knowledge CI', 'ci', 'primary');
  return `${heading('WORKSPACE OVERVIEW', 'Intelligence overview', 'Track what your organization knows, what changed, and what needs a second look.', button('Add source', 'ingest', 'plus'))}
    <section class="hero panel">
      <div class="hero-copy">${pill('KNOWLEDGE CI', 'violet')}<h2>${state.demo ? 'What changes when<br>policy changes?' : 'See what depends<br>on your evidence.'}</h2>
      <p>${state.demo ? 'Propose a new production retry limit and trace its effect across a decision, a runbook, and a rollout.' : 'Follow source changes through decisions, procedures, and projects. Review the evidence before updating approved guidance.'}</p>
      <div class="row-actions">${demoAction}${state.demo && latest ? button('Reset demo', 'reset', 'history', 'quiet') : ''}</div></div>
      <div class="hero-art" aria-hidden="true"><div class="ring ring-one"></div><div class="ring ring-two"></div><div class="ring ring-three"></div>
        <div class="grid-lines"></div><div class="art-core">${icon('workflow')}</div><div class="art-satellite satellite-a">${icon('git-branch')}</div><div class="art-satellite satellite-b">${icon('book-open')}</div><div class="art-satellite satellite-c">${icon('network')}</div>
      </div>
    </section>
    <section class="stats" aria-label="Workspace metrics">
      ${metric('Knowledge sources', state.sources.length, 'Across all source types', 'database', 'violet')}
      ${metric('Open Memory PRs', open.length, 'Awaiting a reviewer', 'git-pull-request', 'amber')}
      ${metric('Affected records', reviews, 'Flagged by open reviews', 'workflow', 'blue')}
      ${metric('Radar discoveries', activeDiscoveries.length, 'Cross-project connections', 'radar', 'aqua')}
    </section>
    <div class="split">
      <section class="panel section"><div class="section-head"><div><h2>ECHO Radar</h2><p>Historical work with a connection to active issues.</p></div>${link('Open Radar', 'radar', 'quiet')}</div>
       ${activeDiscoveries[0] ? radarCard(activeDiscoveries[0], true) : empty('Cross-project matches appear after related incidents and issues are added.')}</section>
      <section class="panel section"><div class="section-head"><div><h2>Knowledge activity</h2><p>Recent changes to organizational memory.</p></div>${link('View timeline', 'timeline', 'quiet')}</div>
       ${state.events.length ? `<ol class="events">${timelineRows(state.events.slice(0, 4))}</ol>` : empty('Add a source to start the activity history.')}</section>
    </div>${evaluationCard()}`;
}

function library(decisions = false) {
  const items = decisions ? state.sources.filter((item) => item.kind === 'decision') : state.sources;
  return `${heading(decisions ? 'ORGANIZATIONAL MEMORY' : 'SOURCE MANAGEMENT', decisions ? 'Decision DNA' : 'Knowledge Library', decisions ? 'Find the reasoning, alternatives, and evidence behind past decisions.' : 'Browse original evidence, source dependencies, and preserved versions.', button('Add source', decisions ? 'ingest-decision' : 'ingest', 'plus', 'primary'))}
  ${items.length ? `<section class="panel section library">${items.map((item) => {
    const underReview = pending().some((change) => change.affected.some((hit) => hit.sourceId === item.id) || change.sourceId === item.id);
    return `<article class="source-row"><div class="tile-icon violet">${icon(kindIcon(item.kind))}</div><div class="source-body"><h2>${esc(item.title)}</h2><p>${esc(item.kind)} ${item.project ? `· ${esc(item.project)}` : ''} · ${item.versions.length} version${item.versions.length === 1 ? '' : 's'} · ${item.dependencies.length} dependencies</p>
    ${decisions ? `<blockquote>${esc(version(item).text)}</blockquote>` : ''}</div>
    <div class="row-actions">${status(underReview ? 'review required' : item.status)}${button('Versions', `versions:${item.id}`, 'history')}${button('New version', `ingest:${item.id}`, 'plus', 'quiet')}</div></article>`;
  }).join('')}</section>` : empty(decisions ? 'Add a decision record with its rationale and evidence.' : 'Add a document or paste source text.')}`;
}

function askView() {
  return `${heading('EVIDENCE RETRIEVAL', 'Ask Nexus', 'Ask about decisions, policies, and project history. Open any citation to inspect the source.')}
  <section class="panel section ask-panel"><form data-form="ask"><label for="question">Your question</label><textarea id="question" name="query" required maxlength="1000" placeholder="What is the current production retry limit?"></textarea>
  <div class="row-actions ask-controls"><label class="check"><input type="checkbox" name="history"> Include historical versions</label>${state.model ? `<label class="check"><input type="checkbox" name="model"> Use ${esc(state.model)}</label>` : ''}<button class="button primary">${icon('search')} Search evidence</button></div>
  </form></section>
  ${response ? `<section class="panel section answer"><div class="section-head"><div><h2>${esc(question)}</h2><p>${esc(response.mode === 'model-selected' ? `Selected by ${response.model}` : response.mode === 'extractive' ? 'Matched source excerpts' : 'Insufficient evidence')}. You can ask a follow-up above.</p></div></div>
    ${response.answer ? `<p>${esc(response.answer)}</p>` : response.citations.map((entry) => `<article class="citation"><div class="citation-top">${pill(`[${entry.id}] v${entry.number}`, 'violet')}${entry.underReview ? status('review required') : ''}${!entry.current ? pill(entry.versionStatus) : ''}</div><blockquote>${esc(entry.quote)}</blockquote>${button(entry.title, `evidence:${entry.sourceId}:${entry.versionId}`, 'book-open', 'quiet')}</article>`).join('')}
  </section>` : ''}`;
}

function changePanel(change) {
  const item = source(change.sourceId);
  const before = version(item, change.base);
  const after = version(item, change.proposed);
  const names = (path) => path.map((id) => source(id)?.title ?? id).join(' → ');
  const showDiff = (entries, itemVersion, label, tone) => `<div class="diff-side ${tone}"><h3>${label} · v${itemVersion.number}</h3>${entries.length ? entries.map((entry) => `<blockquote>${esc(entry.quote)}</blockquote>`).join('') : '<p>No changed excerpts.</p>'}${button('Open full source', `evidence:${item.id}:${itemVersion.id}`, 'book-open', 'quiet')}</div>`;
  return `<section class="panel section change-detail">
  <div class="section-head"><div><h2>${esc(item.title)}</h2><p>Proposed ${esc(date(change.at))} by ${esc(change.by)}</p></div>${status(change.status)}</div>
  <div class="diff">${showDiff(change.delta.removed, before, 'Removed evidence', 'removed')}${showDiff(change.delta.added, after, 'Added evidence', 'added')}</div>
  <h3 class="subheading">Dependency paths</h3>
  ${change.affected.length ? `<div class="impact-list"><div class="impact-root">${icon('file-text')}${esc(item.title)}</div>${change.affected.map((hit, index) => {
    const target = source(hit.sourceId);
    return `<details class="impact-node ${hit.path.length > 2 ? 'transitive' : ''}" ${index === 0 ? 'open' : ''}><summary>${icon(kindIcon(target.kind))}<span>${esc(target.title)}</span>${pill(hit.path.length === 2 ? 'Direct' : `${hit.path.length - 1} hops`)}${status(hit.status)}</summary>
      <div><p>${esc(names(hit.path))}</p><blockquote>${esc(version(target, hit.base).text)}</blockquote>${button('Open affected evidence', `evidence:${target.id}:${hit.base}`, 'book-open', 'quiet')}</div>
    </details>`;
  }).join('')}</div>` : empty('No linked records depend on the changed evidence.')}
  ${change.reviewedBy ? `<div class="review-note"><strong>${esc(change.reviewedBy)} · ${esc(date(change.reviewedAt))}</strong><p>${esc(change.note)}</p></div>` : state.role === 'reviewer' ? button('Review Memory PR', `review:${change.id}`, 'git-pull-request', 'primary') : '<p>A workspace reviewer can resolve this request.</p>'}
  </section>`;
}

function changesView(isReview) {
  const entry = state.changes.find((change) => change.id === selectedChange) ?? state.changes[0];
  return `${heading(isReview ? 'HUMAN REVIEW' : 'CONTINUOUS INTELLIGENCE', isReview ? 'Memory PR' : 'Knowledge CI', isReview ? 'Review proposed knowledge changes, resolve affected records, and inspect the audit trail.' : 'Trace changed source evidence to the decisions, runbooks, and projects that depend on it.', state.demo && !pending().length ? button('Simulate policy update', 'propose', 'git-branch') : '')}
  ${entry ? `<div class="change-layout"><aside class="panel change-list" aria-label="Source changes"><h2>${isReview ? 'Review queue' : 'Source changes'}</h2>${state.changes.map((change) => `<button class="change-pick ${entry.id === change.id ? 'selected' : ''}" data-action="select:${change.id}"><strong>${esc(source(change.sourceId)?.title)}</strong><small>${change.affected.length} affected · ${esc(change.status)}</small></button>`).join('')}</aside>${changePanel(entry)}</div>` : empty('Add a new version to an existing source to start a review.')}`;
}

function preflight() {
  return `${heading('EVIDENCE REVIEW', 'Decision Preflight', 'Inspect precedents, historical evidence, and open reviews before making a proposal.')}
    <section class="panel section"><form data-form="preflight"><label>Proposed decision<textarea name="proposed" required maxlength="1000" placeholder="Keep five retries for the next production rollout.">${esc(proposal)}</textarea></label>
    <div class="row-actions"><button class="button primary">${icon('shield-check')} Check proposal</button></div></form></section>
    ${brief ? `<section class="panel section answer"><h2>Evidence briefing</h2>
      ${brief.open.length ? `<h3 class="subheading">Open reviews</h3><div class="row-actions">${brief.open.map((item) => button(item.title, `change:${item.id}`, 'workflow')).join('')}</div>` : '<p>No open reviews matched the retrieved evidence.</p>'}
      <h3 class="subheading">Precedents and supporting evidence</h3>
      ${brief.evidence.length ? brief.evidence.map((entry) => `<article class="citation">${entry.current ? pill('Current record', 'green') : pill(entry.versionStatus)}${entry.underReview ? status('review required') : ''}
        <blockquote>${esc(entry.quote)}</blockquote>${button(entry.title, `evidence:${entry.sourceId}:${entry.versionId}`, 'book-open', 'quiet')}</article>`).join('') : empty('The proposal has no matching evidence in this workspace.')}
      <h3 class="subheading">Questions for reviewers</h3><p>Which cited conditions apply to this proposal? Are relevant records missing or under review?</p>
    </section>` : ''}`;
}

function render() {
  if (!state) return;
  const page = selectedPage();
  const label = nav.find(([id]) => id === page)[1];
  const views = {
    overview, library: () => library(), ask: askView, decisions: () => library(true),
    radar: () => `${heading('PROACTIVE DISCOVERY', 'ECHO Radar', 'Discover relevant historical incidents when a different project reports a similar issue.')}
      <section class="panel section">${state.discoveries.length ? state.discoveries.map((item) => radarCard(item)).join('') : empty('Add an incident report and a related issue from a different project.')}</section>`,
    ci: () => changesView(false), reviews: () => changesView(true), preflight,
    timeline: () => `${heading('AUDIT HISTORY', 'Knowledge Timeline', 'Follow source versions, review decisions, and discovery feedback.')}${state.events.length ? `<section class="panel section"><ol class="events">${timelineRows(state.events)}</ol></section>` : empty('There is no recorded activity yet.')}`,
  };
  root.innerHTML = `<div class="layout"><aside class="sidebar ${mobileOpen ? 'mobile-open' : ''}">
    <a href="#overview" class="brand"><div class="brand-mark">${icon('network')}</div><span>Neural Nexus<small>ORGANIZATIONAL INTELLIGENCE</small></span></a>
    <div class="nav-label">Workspace</div>
    <nav aria-label="Workspace navigation">${nav.map(([id, name, glyph]) => `<a href="#${id}" ${id === page ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${name}</span>${id === 'reviews' && pending().length ? `<small class="nav-count">${pending().length}</small>` : ''}</a>`).join('')}</nav>
    <div class="side-foot"><div class="workspace-icon">${icon(state.demo ? 'sparkles' : 'shield-check')}</div><div><strong>${state.demo ? 'Demo workspace' : esc(state.actor)}</strong><small>${state.demo ? 'Synthetic data' : esc(state.role)}</small></div></div>
  </aside><div class="content"><header class="topbar"><div class="crumb">${button('Menu', 'menu', 'menu', 'mobile-menu')}<span>Workspace</span>${icon('chevron-right')}<strong>${esc(label)}</strong></div><div class="top-status">${state.demo ? pill('Synthetic demo', 'violet') : button('Sign out', 'logout', 'x', 'quiet')}</div></header>
    <main id="main" tabindex="-1">${views[page]()}</main><footer>Neural Nexus <span>TRIVORA · Project Echo</span></footer></div></div>`;
}

function showDialog(title, body) {
  dialog.innerHTML = `<div class="dialog-head"><h2>${esc(title)}</h2><button class="button quiet icon-only" data-action="close" aria-label="Close">${icon('x')}</button></div>${body}`;
  if (!dialog.open) dialog.showModal();
}

function ingestDialog(id, decision = false) {
  const item = source(id);
  const metadata = item ? `<input type="hidden" name="sourceId" value="${item.id}"><p>Currently approved: v${version(item).number}. The new version will open a Memory PR.</p>` :
    `<div class="form-grid"><label>Title<input name="title" required maxlength="140"></label><label>Project<input name="project" maxlength="100" placeholder="Platform"></label>
    <label>Source type<select name="kind">${state.kinds.map((kind) => `<option ${decision && kind === 'decision' ? 'selected' : ''}>${kind}</option>`).join('')}</select></label></div>
    ${state.sources.length ? `<details class="dependency-select"><summary>Link evidence dependencies</summary><div>${state.sources.map((item) => `<label class="check"><input type="checkbox" name="dependency" value="${item.id}">${esc(item.title)}</label>`).join('')}</div></details>` : ''}`;
  showDialog(item ? `Propose a version · ${item.title}` : 'Add knowledge source', `<form data-form="ingest">${metadata}
    <label>Upload a document<input type="file" name="file" accept=".pdf,.docx,.txt,.md"></label>
    <label>Or paste source text<textarea name="text" rows="7" maxlength="48000" placeholder="Paste a policy, report, transcript, or decision record"></textarea></label>
    <p class="form-error" role="alert"></p><div class="row-actions"><button class="button primary">${icon('upload')}${item ? 'Propose version' : 'Ingest source'}</button></div></form>`);
}

function historyDialog(id) {
  const item = source(id);
  showDialog(item.title, `<p>${esc(item.kind)} ${item.project ? `· ${esc(item.project)}` : ''}</p>
    ${item.dependencies.length ? `<p>Depends on ${item.dependencies.map((dep) => esc(source(dep)?.title)).join(', ')}.</p>` : ''}
    <div class="version-list">${[...item.versions].reverse().map((entry) => `<div><span><strong>Version ${entry.number}</strong><small>${esc(entry.origin)} · ${esc(date(entry.at))}</small></span>${pill(entry.id === item.current ? 'Current record' : 'Archived or proposed', entry.id === item.current ? 'green' : '')}${button('Read', `evidence:${id}:${entry.id}`, 'book-open')}</div>`).join('')}</div>`);
}

function reviewDialog(id) {
  const change = state.changes.find((entry) => entry.id === id);
  const opts = ['updated', 'confirmed valid', 'superseded', 'disputed', 'no longer applicable'];
  showDialog('Review Memory PR', `<form data-form="review" data-id="${id}">
    <p>Choose how each affected record should be handled. Approval applies the proposed version and preserves original evidence.</p>
    ${change.affected.map((hit) => {
      const item = source(hit.sourceId);
      return `<fieldset data-hit="${item.id}"><legend>${esc(item.title)}</legend>
      <label>Disposition<select name="status:${item.id}"><option value="">Select a disposition</option>${opts.map((option) => `<option>${option}</option>`).join('')}</select></label>
      <label class="revision" hidden>Revised guidance<textarea name="text:${item.id}" maxlength="48000" rows="4">${esc(version(item, hit.base).text)}</textarea></label></fieldset>`;
    }).join('')}
    <label>Review rationale<textarea name="note" required maxlength="3000" rows="3" placeholder="Record what you verified and why."></textarea></label>
    <p class="form-error" role="alert"></p><div class="row-actions"><button class="button primary" name="outcome" value="approved">${icon('check')} Approve and apply</button><button class="button" name="outcome" value="rejected">${icon('x')} Reject proposal</button></div>
    </form>`);
}

function navigate(page) {
  mobileOpen = false;
  if (selectedPage() !== page || location.hash !== '#' + page) location.hash = page;
  else render();
}

async function act(target, identity) {
  const [action, id, extra] = target.dataset.action.split(':');
  switch (action) {
    case 'reload': return load(identity);
    case 'menu': mobileOpen = !mobileOpen; return render();
    case 'logout': switchIdentity(''); return showSignIn();
    case 'ingest': return ingestDialog(id);
    case 'ingest-decision': return ingestDialog(undefined, true);
    case 'versions': return historyDialog(id);
    case 'evidence': {
      const { title, version: record, status: lifecycle } = await api(`sources/${id}/versions/${extra}`, { identity });
      identity.signal.throwIfAborted();
      return showDialog(title, `<div class="row-actions">${pill(`Version ${record.number}`, 'violet')}${status(lifecycle)}${button('All versions', `versions:${id}`, 'history', 'quiet')}</div>
      <p>${esc(record.origin)} · Added by ${esc(record.by)} · ${esc(date(record.at))}</p><pre class="evidence-text">${esc(record.text)}</pre><p class="hash">SHA-256 ${esc(record.hash)}</p>`);
    }
    case 'change': selectedChange = id; return navigate('ci');
    case 'select': selectedChange = id; render(); return root.querySelector(`[data-action="select:${id}"]`)?.focus();
    case 'review': return reviewDialog(id);
    case 'close': return dialog.close();
    case 'radar':
      await api(`discoveries/${id}/feedback`, { method: 'POST', body: { value: extra }, identity });
      if (!await load(identity)) return;
      identity.signal.throwIfAborted();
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
      return showDialog('Reset synthetic demo?', `<p>This clears sources and reviews from the current demo session.</p><div class="row-actions">${button('Cancel', 'close')}${button('Reset demo', 'confirm-reset', 'history', 'primary')}</div>`);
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

document.addEventListener('click', async (event) => {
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
  if (select) select.closest('fieldset').querySelector('.revision').hidden = select.value !== 'updated';
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  const submit = event.submitter;
  const identity = session;
  const signal = form.dataset.form === 'ask' || form.dataset.form === 'preflight'
    ? AbortSignal.any([identity.signal, evidenceRequests.signal]) : identity.signal;
  const submits = [...form.querySelectorAll('button')];
  submits.forEach((entry) => entry.disabled = true);
  form.setAttribute('aria-busy', 'true');
  try {
    if (form.dataset.form === 'login') {
      switchIdentity(data.get('token').trim());
      root.innerHTML = '<main class="login"><p role="status">Loading workspace…</p></main>';
      await load(session);
    } else if (form.dataset.form === 'ask') {
      const query = data.get('query').trim();
      const result = await api('ask', {
        method: 'POST', body: { query, followup: question, history: data.has('history'), useModel: data.has('model') }, identity, signal,
      });
      signal.throwIfAborted();
      response = result;
      question = query;
      if (selectedPage() === 'ask') {
        render();
        const nextForm = root.querySelector('[data-form="ask"]');
        nextForm.elements.history.checked = data.has('history');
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
  }
});

addEventListener('hashchange', () => {
  mobileOpen = false;
  render();
  document.querySelector('#main')?.focus({ preventScroll: true });
});
root.innerHTML = '<main class="login"><p role="status">Loading workspace…</p></main>';
await load();
