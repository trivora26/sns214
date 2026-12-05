import './style.css';
import './prism-ui.css';
import { renderPrism } from './prism-ui.js';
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
let session = new AbortController();
let evidenceRequests = new AbortController();
let releaseRefresh;
let prismRead = 0;
const selectedPage = () => visibleNav().some(([id]) => id === location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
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
  clearInterval(releaseRefresh);
  prismRead += 1;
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
    clearInterval(releaseRefresh);
    if (state.prism) releaseRefresh = setInterval(refreshVisibleReleases, 15_000);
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

function radarCard(item, compact = false) {
  const incident = source(item.incident);
  const issue = source(item.issue);
  const currentEvidence = version(issue, item.issueVersion);
  const conditions = version(incident, item.incidentVersion).text
    .match(/(?:This applies when|Applies when|Conditions:|Requires)[^.?!\n]*[.?!]?/i)?.[0];
  return `<article class="radar-card">
    <div class="radar-top"><div class="tile-icon aqua">${icon('radar')}</div><div>${pill(`${incident.project} → ${issue.project}`, 'aqua')}<h3>${esc(issue.title)}</h3></div></div>
    <p>Historical connection · ${esc(incident.title)}</p>
    ${compact ? '' : `<div class="radar-comparison">
      <div><h4>Current issue</h4><blockquote>${esc(currentEvidence.text.slice(0, 320))}${currentEvidence.text.length > 320 ? '…' : ''}</blockquote>
      ${button('View issue evidence', `evidence:${issue.id}:${item.issueVersion}`, 'book-open', 'quiet')}</div>
      <div><h4>Historical observation</h4><blockquote>${esc(item.evidence.quote)}</blockquote></div>
    </div><p>Shared terms include ${esc(item.evidence.overlap.join(', '))}. Verify the cause and operating conditions before applying the fix.</p>`}
    ${item.solution ? `<blockquote>${esc(item.solution.quote)}</blockquote>` : '<p>The incident has no extracted resolution.</p>'}
    ${!compact && conditions ? `<p>${esc(conditions)}</p>` : ''}
    <div class="row-actions">${button('View incident evidence', `evidence:${incident.id}:${item.incidentVersion}`, 'book-open', 'quiet')}
    ${compact ? '' : item.feedback ? status(item.feedback === 'dismissed' ? 'not useful' : item.feedback) : `${button('Useful', `radar:${item.id}:useful`, 'check')}${button('Not useful', `radar:${item.id}:dismissed`, 'x')}`}</div>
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
  const newest = state.changes.slice(0, 4);
  const activeDiscoveries = state.discoveries.filter((item) => item.feedback !== 'dismissed');
  const policy = state.sources.find((item) => item.kind === 'policy' && item.title === 'Production retry policy');
  const latest = state.changes.find((item) => item.sourceId === policy?.id);
  const simulation = state.demo && (!latest || latest.status === 'rejected');
  return `${heading('LIVING ORGANIZATIONAL MEMORY', 'Intelligence overview', 'Remember the evidence behind decisions, discover what worked before, and review guidance when sources change.', button('Add source', 'ingest', 'plus'))}
    <section class="panel section attention">
      <div class="section-head"><div><h2>Knowledge requiring attention</h2><p>Knowledge CI follows explicit source links to decisions, procedures, and projects.</p></div>
      ${open.length ? pill(`${open.length} open`, 'amber') : pill('No open reviews', 'green')}</div>
      ${open.length ? `<ul class="change-feed">${open.slice(0, 4).map((change) => `<li><div class="tile-icon amber">${icon('workflow')}</div><div><strong>${esc(source(change.sourceId)?.title)}</strong><p>${change.affected.length} linked records require review.</p></div>
        ${button('Inspect impact', `change:${change.id}`, 'arrow-right', 'primary')}</li>`).join('')}</ul>` :
        `<div class="row-actions">${simulation ? button('Simulate policy update', 'propose', 'git-branch', 'primary') : latest ? button('View change impact', `change:${latest.id}`, 'workflow', 'primary') : link('Open Knowledge Library', 'library', 'primary')}
        ${state.demo && latest ? button('Reset demo', 'reset', 'history', 'quiet') : ''}</div>`}
    </section>
    <div class="split overview-grid">
      <section class="panel section"><div class="section-head"><div><h2>ECHO Radar</h2><p>Historical work that might help an active project.</p></div>${link('Open Radar', 'radar', 'quiet')}</div>
      ${activeDiscoveries[0] ? radarCard(activeDiscoveries[0], true) : empty('Cross-project matches appear after related incidents and issues are added.')}</section>
      <section class="panel section"><div class="section-head"><div><h2>Recent changes</h2><p>Proposed and decided updates to guidance.</p></div>${link('Open Knowledge CI', 'ci', 'quiet')}</div>
      ${newest.length ? `<ul class="change-feed">${newest.map((change) => `<li><div class="tile-icon">${icon('git-branch')}</div><div><strong>${esc(source(change.sourceId)?.title)}</strong><p>${esc(date(change.reviewedAt ?? change.at))}</p></div>${status(change.status)}${button('View', `change:${change.id}`, 'chevron-right', 'quiet')}</li>`).join('')}</ul>` : empty('New source versions and review decisions will appear here.')}</section>
    </div>
    <section class="panel section activity-panel"><div class="section-head"><div><h2>Knowledge activity</h2><p>${state.sources.length} source${state.sources.length === 1 ? '' : 's'} in the workspace.</p></div>${link('View timeline', 'timeline', 'quiet')}</div>
      ${state.events.length ? `<ol class="events">${timelineRows(state.events.slice(0, 4))}</ol>` : empty('Add a source to start the activity history.')}</section>
    ${state.demo ? evaluationCard() : ''}`;
}

function library(decisions = false) {
  const items = decisions ? state.sources.filter((item) => item.kind === 'decision') : state.sources;
  return `${heading(decisions ? 'ORGANIZATIONAL MEMORY' : 'SOURCE MANAGEMENT', decisions ? 'Decision DNA' : 'Knowledge Library', decisions ? 'Find the reasoning, alternatives, and evidence behind past decisions.' : 'Browse original evidence, source dependencies, and preserved versions.', button('Add source', decisions ? 'ingest-decision' : 'ingest', 'plus', 'primary'))}
  ${items.length ? `<section class="panel section library">${items.map((item) => {
    const underReview = pending().some((change) => change.affected.some((hit) => hit.sourceId === item.id) || change.sourceId === item.id);
    return `<article class="source-row"><div class="tile-icon violet">${icon(kindIcon(item.kind))}</div><div class="source-body"><h2>${esc(item.title)}</h2><p>${esc(item.kind)} ${item.project ? `· ${esc(item.project)}` : ''} · ${item.versions.length} version${item.versions.length === 1 ? '' : 's'} · ${item.dependencies.length} ${item.dependencies.length === 1 ? 'dependency' : 'dependencies'}</p>
    ${decisions ? `<blockquote>${esc(version(item).text)}</blockquote>` : ''}</div>
    <div class="row-actions">${status(underReview ? 'review required' : item.status)}${button('Versions', `versions:${item.id}`, 'history')}${button('New version', `ingest:${item.id}`, 'plus', 'quiet')}</div></article>`;
  }).join('')}</section>` : empty(decisions ? 'Add a decision record with its rationale and evidence.' : 'Add a document or paste source text.')}`;
}

function askView() {
  return `${heading('EVIDENCE RETRIEVAL', 'Ask Nexus', 'Ask about decisions, policies, and project history. Open any citation to inspect the source.')}
  <section class="panel section ask-panel"><form data-form="ask"><label for="question">Your question</label><textarea id="question" name="query" required maxlength="1000" placeholder="What is the current production retry limit?"></textarea>
  ${state.prism ? '<label>Search scope<select name="scope"><option value="vault">My departmental vault</option><option value="released">Approved delivery packages</option></select></label>' : ''}
  <div class="row-actions ask-controls"><label class="check"><input type="checkbox" name="history"> Include historical versions</label>${state.model ? `<label class="check"><input type="checkbox" name="model"> Use ${esc(state.model)}</label>` : ''}<button class="button primary">${icon('search')} Search evidence</button></div>
  </form></section>
  ${response ? `<section class="panel section answer"><div class="section-head"><div><h2>${esc(question)}</h2><p>${esc(response.mode === 'model-selected' ? `Selected by ${response.model}` : response.mode === 'extractive' ? 'Matched source excerpts' : 'Insufficient evidence')}. You can ask a follow-up above.</p></div></div>
    ${response.answer ? `<p>${esc(response.answer)}</p>` : response.citations.map((entry) => `<article class="citation"><div class="citation-top">${pill(entry.scope === 'released' ? 'Approved disclosure' : `[${entry.id}] v${entry.number}`, 'violet')}${entry.underReview ? status('review required') : ''}${!entry.current ? pill(entry.versionStatus) : ''}</div><blockquote>${esc(entry.quote)}</blockquote>${button(entry.title, entry.scope === 'released' ? `package:${entry.sourceId}` : `evidence:${entry.sourceId}:${entry.versionId}`, 'book-open', 'quiet')}</article>`).join('')}
  </section>` : ''}`;
}

function changePanel(change) {
  const item = source(change.sourceId);
  const before = version(item, change.base);
  const after = version(item, change.proposed);
  const diffDescription = {
    formatting: 'The evidence was reformatted. No linked records require revalidation.',
    reordered: 'The order of the passages changed. Inspect both full versions and revalidate the linked records.',
    structural: 'The document structure changed. Inspect both full versions and revalidate the linked records.',
  }[change.delta.kind];
  const showDiff = (entries, itemVersion, label, tone) => `<div class="diff-side ${tone}"><h3>${label} · v${itemVersion.number}</h3>${entries.length ? entries.map((entry) => `<blockquote>${esc(entry.quote)}</blockquote>`).join('') : '<p>No sentence additions or removals.</p>'}${button('Open full source', `evidence:${item.id}:${itemVersion.id}`, 'book-open', 'quiet')}</div>`;
  const activeReview = !change.reviewedBy && state.role === 'reviewer';
  return `<section class="panel section change-detail">
  <div class="section-head"><div><h2>${esc(item.title)}</h2><p>Proposed ${esc(date(change.at))} by ${esc(change.by)}</p></div>${status(change.status)}</div>
  <div class="diff">${showDiff(change.delta.removed, before, 'Previous evidence', 'removed')}${showDiff(change.delta.added, after, 'Proposed evidence', 'added')}</div>
  ${diffDescription ? `<p class="impact-explanation">${diffDescription}</p>` : ''}
  <h3 class="subheading">Dependency paths</h3>
  <p class="impact-explanation">Each path follows the explicit dependency links people recorded. Knowledge CI shows one shortest path per affected record.</p>
  ${change.affected.length ? `<div class="impact-list"><div class="impact-root">${icon('file-text')}${esc(item.title)}</div>${change.affected.map((hit, index) => {
    const target = source(hit.sourceId);
    return `<details class="impact-node ${hit.path.length > 2 ? 'transitive' : ''}" ${index === 0 ? 'open' : ''}><summary>${icon(kindIcon(target.kind))}<span>${esc(target.title)}</span>${pill(hit.path.length === 2 ? 'Direct' : `${hit.path.length - 1} hops`)}${status(hit.status)}</summary>
      <div><ol class="dependency-path" aria-label="Shortest recorded dependency path">${hit.path.map((id, hop) => {
        const node = source(id);
        const pinned = hop === 0 ? change.base : change.affected.find((item) => item.sourceId === id)?.base;
        return `<li>${hop ? icon('chevron-right') : ''}${button(node.title, `evidence:${id}:${pinned ?? node.current}`, kindIcon(node.kind), 'quiet')}</li>`;
      }).join('')}</ol>
      <p>${hit.path.length === 2 ? 'This record depends directly on the changed source.' : 'This record depends on a linked record downstream of the changed source.'}</p>
      <blockquote>${esc(version(target, hit.base).text)}</blockquote>${button('Open affected evidence', `evidence:${target.id}:${hit.base}`, 'book-open', 'quiet')}</div>
    </details>`;
  }).join('')}</div>` : empty('No linked records depend on the changed evidence.')}
  ${change.reviewedBy ? `<div class="review-note"><strong>${esc(change.reviewedBy)} · ${esc(date(change.reviewedAt))}</strong><p>${esc(change.note)}</p></div>` : activeReview ? button('Review Memory PR', `review:${change.id}`, 'git-pull-request', 'primary') : '<p>A workspace reviewer can resolve this request.</p>'}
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
        <blockquote>${esc(entry.quote)}</blockquote>${button(entry.title, entry.scope === 'released' ? `package:${entry.sourceId}` : `evidence:${entry.sourceId}:${entry.versionId}`, 'book-open', 'quiet')}</article>`).join('') : empty('The proposal has no matching evidence in this workspace.')}
      <h3 class="subheading">Questions for reviewers</h3><p>Which cited conditions apply to this proposal? Are relevant records missing or under review?</p>
    </section>` : ''}`;
}

function render() {
  if (!state) return;
  const page = selectedPage();
  const label = visibleNav().find(([id]) => id === page)[1];
  const groups = visibleGroups();
  const group = groups.find(([, entries]) => entries.some(([id]) => id === page))?.[0];
  const navLink = ([id, name, glyph]) => `<a href="#${id}" ${id === page ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${name}</span>${id === 'reviews' && pending().length ? `<small class="nav-count">${pending().length}</small>` : ''}</a>`;
  document.title = `${label} · Neural Nexus`;
  const views = {
    overview, library: () => library(), ask: askView, decisions: () => library(true),
    radar: () => `${heading('PROACTIVE DISCOVERY', 'ECHO Radar', 'Discover relevant historical incidents when a different project reports a similar issue.')}
      <section class="panel section">${state.discoveries.length ? state.discoveries.map((item) => radarCard(item)).join('') : empty('Add an incident report and a related issue from a different project.')}</section>`,
    ci: () => changesView(false), reviews: () => changesView(true), preflight,
    prism: () => '<div id="prism-workspace"><p role="status">Loading departmental sharing…</p></div>',
    timeline: () => `${heading('AUDIT HISTORY', 'Knowledge Timeline', 'Follow source versions, review decisions, and discovery feedback.')}${state.events.length ? `<section class="panel section"><ol class="events">${timelineRows(state.events)}</ol></section>` : empty('There is no recorded activity yet.')}`,
  };
  root.innerHTML = `<div class="layout"><aside id="workspace-sidebar" class="sidebar ${mobileOpen ? 'mobile-open' : ''}">
    <a href="#overview" class="brand"><div class="brand-mark">${icon('network')}</div><span>Neural Nexus<small>LIVING MEMORY</small></span></a>
    <nav aria-label="Workspace navigation">${navLink(overviewLink)}${groups.map(([name, entries]) => `<div class="nav-group" role="group" aria-label="${name}"><p class="nav-label">${name}</p>${entries.map(navLink).join('')}</div>`).join('')}</nav>
    <div class="side-foot"><div class="workspace-icon">${icon(state.demo ? 'sparkles' : 'shield-check')}</div><div><strong>${state.demo ? 'Demo workspace' : esc(state.actor)}</strong><small>${state.demo ? 'Synthetic data' : esc(state.role)}</small></div></div>
  </aside>${mobileOpen ? '<button class="mobile-backdrop" data-action="menu" tabindex="-1" aria-label="Close menu"></button>' : ''}
    <div class="content"><header class="topbar"><div class="crumb"><button class="button mobile-menu" data-action="menu" aria-controls="workspace-sidebar" aria-expanded="${mobileOpen}">${icon('menu')}Menu</button><span>${esc(group ?? 'Workspace')}</span>${icon('chevron-right')}<strong>${esc(label)}</strong></div><div class="top-status">${state.demo ? pill('Synthetic demo', 'violet') : button('Sign out', 'logout', 'x', 'quiet')}</div></header>
    <main id="main" tabindex="-1" ${mobileOpen ? 'inert' : ''}>${views[page]()}</main><footer>Neural Nexus <span>TRIVORA · Project Echo</span></footer></div></div>`;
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
    target.innerHTML = `<p role="alert">${esc(error.message)}</p>`;
  }
}

async function refreshVisibleReleases() {
  if (!state?.prism || document.hidden) return;
  if (selectedPage() === 'prism') void loadPrism(session, true);
  const current = response;
  const packageDialog = dialog.open && dialog.dataset.packageId;
  const ids = new Set(current?.citations.filter(({ scope }) => scope === 'released').map(({ sourceId }) => sourceId));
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
  if (response === current && current?.citations.some(({ scope }) => scope === 'released')) {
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
    <p>${change.by === state.actor ? 'A different reviewer must approve this proposal. You can reject it with a rationale.' : 'Choose a disposition for each affected record. Approval applies the proposal and preserves original evidence.'}</p>
    ${change.affected.map((hit) => {
      const item = source(hit.sourceId);
      return `<fieldset data-hit="${item.id}"><legend>${esc(item.title)}</legend>
      <label>Disposition<select name="status:${item.id}"><option value="">Select a disposition</option>${opts.map((option) => `<option>${option}</option>`).join('')}</select></label>
      <label class="revision" hidden>Revised guidance<textarea name="text:${item.id}" maxlength="48000" rows="4">${esc(version(item, hit.base).text)}</textarea></label></fieldset>`;
    }).join('')}
    <label>Review rationale<textarea name="note" required maxlength="3000" rows="3" placeholder="Record what you verified and why."></textarea></label>
    <p class="form-error" role="alert"></p><div class="row-actions">${change.by === state.actor ? '' : `<button class="button primary" name="outcome" value="approved">${icon('check')} Approve and apply</button>`}<button class="button" name="outcome" value="rejected">${icon('x')} Reject proposal</button></div>
    </form>`);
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

async function act(target, identity) {
  const [action, id, extra] = target.dataset.action.split(':');
  switch (action) {
    case 'reload': return load(identity);
    case 'refresh-prism': return loadPrism(identity);
    case 'menu': return toggleMenu();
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
    case 'package': {
      const item = await api(`prism/packages/${id}?purpose=${deliveryPurpose}`, { identity });
      identity.signal.throwIfAborted();
      const { component, delayDays, scheduleImpact, mitigation } = item.fields;
      showDialog('Approved delivery package', `<p>Released by ${esc(item.originDepartment)} for delivery planning · Expires ${esc(date(item.expiresAt))}</p>
        <p>${esc(component)} · ${esc(delayDays)} days of delay · Schedule impact ${esc(scheduleImpact)} · Mitigation ${esc(mitigation)}</p>`);
      dialog.dataset.packageId = id;
      return;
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

document.addEventListener('keydown', (event) => {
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
  const prismAction = event.target.closest('button[data-prism-action]');
  if (prismAction) {
    const [action, id] = prismAction.dataset.prismAction.split(':');
    const identity = session;
    prismAction.disabled = true;
    try {
      const revoke = action === 'revoke';
      await changeDisclosure(`prism/disclosures/${id}/${revoke ? 'revoke' : 'review'}`,
        revoke ? {} : { outcome: action === 'approve' ? 'approved' : 'rejected' }, identity);
    } catch (error) {
      if (!identity.signal.aborted) notify(error.message, true);
    } finally {
      prismAction.disabled = false;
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
  if (select) select.closest('fieldset').querySelector('.revision').hidden = select.value !== 'updated';
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form], form[data-prism]');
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
    if (form.dataset.prism === 'propose') {
      const { sourceId, recipientDepartment, component, delayDays, scheduleImpact, mitigation, expiresAt } = Object.fromEntries(data);
      await changeDisclosure('prism/disclosures', {
        sourceId, recipientDepartment, purpose: deliveryPurpose, expiresAt: new Date(expiresAt).toISOString(),
        fields: { component, delayDays: Number(delayDays), scheduleImpact, mitigation },
      }, identity);
    } else if (form.dataset.form === 'login') {
      switchIdentity(data.get('token').trim());
      root.innerHTML = '<main class="login"><p role="status">Loading workspace…</p></main>';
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

addEventListener('focus', () => void refreshVisibleReleases());
addEventListener('hashchange', () => {
  mobileOpen = false;
  render();
  document.querySelector('#main')?.focus({ preventScroll: true });
});
root.innerHTML = '<main class="login"><p role="status">Loading workspace…</p></main>';
await load();
