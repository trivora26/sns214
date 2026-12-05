import './court.css';
import scaleSvg from 'lucide-static/icons/scale.svg?raw';
import gavelSvg from 'lucide-static/icons/gavel.svg?raw';
import shieldAlertSvg from 'lucide-static/icons/shield-alert.svg?raw';
import { esc, icon, tag, deptName, time, notice, empty, inspector, cap } from './ui.js';

const COURT_GLYPHS = {
  scale: scaleSvg,
  gavel: gavelSvg,
  'shield-alert': shieldAlertSvg,
};

function courtIcon(name) {
  if (COURT_GLYPHS[name]) return `<span class="icon" aria-hidden="true">${COURT_GLYPHS[name]}</span>`;
  return icon(name);
}

const DEBATERS = [
  { id: 'visionary', label: 'Visionary', group: 'Opportunity' },
  { id: 'user_advocate', label: 'User Advocate', group: 'Human impact' },
  { id: 'researcher', label: 'Researcher', group: 'Evidence' },
  { id: 'ai_scientist', label: 'AI Scientist', group: 'Modeling' },
  { id: 'architect', label: 'Architect', group: 'Systems' },
  { id: 'data_engineer', label: 'Data Engineer', group: 'Data & pipelines' },
  { id: 'ux_critic', label: 'UX Critic', group: 'Usability' },
  { id: 'security_officer', label: 'Security Officer', group: 'Security & privacy' },
  { id: 'strategist', label: 'Strategist', group: 'Strategy' },
  { id: 'opposition', label: 'Opposition', group: 'Adversarial' },
];

const JUDGES = [
  { id: 'evidence_judge', label: 'Evidence Judge', focus: 'Source grounding & provenance (30% weight)' },
  { id: 'technical_judge', label: 'Technical Judge', focus: 'Architecture, security & feasibility (30% weight)' },
  { id: 'strategic_judge', label: 'Strategic Judge', focus: 'Strategic fit & execution (25% / 15%)' },
];

const POLICE = [
  { id: 'scope_police', label: 'Scope Police', focus: 'Tasks strictly bounded by verdict scope and conditions' },
  { id: 'compliance_police', label: 'Compliance Police', focus: 'Authorization, department scope, provider gate & critical risk checks' },
  { id: 'execution_police', label: 'Execution Police', focus: 'Required human-submitted evidence before case closure' },
];

const STAGES = [
  { id: 'registered', label: 'Registered' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'cross_examination', label: 'Cross-exam' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'deliberation', label: 'Deliberation' },
  { id: 'verdict', label: 'Verdict' },
  { id: 'enforcement', label: 'Enforcement' },
  { id: 'closed', label: 'Closed' },
];

const QUOTE_FOUND_META = {
  label: 'Quote found in source',
  css: 'court-evidence-verified',
  flagCss: 'court-flag-ok',
  note: 'Quote occurs in a supplied department source; semantic support for the claim is not checked.',
};

const EVIDENCE_CLASSES = {
  quote_found: QUOTE_FOUND_META,
  verified_source: QUOTE_FOUND_META,
  user_assumption: { label: 'User assumption', css: 'court-evidence-assumption', flagCss: 'court-flag-neutral', note: 'Stated premise from brief or debater assumption.' },
  model_hypothesis: { label: 'Model hypothesis', css: 'court-evidence-hypothesis', flagCss: 'court-flag-simulated', note: 'Unchecked model hypothesis; requires corroboration.' },
  unverified_reference: { label: 'Unverified reference', css: 'court-evidence-unverified', flagCss: 'court-flag-degraded', note: 'Referenced claim not found in supplied department sources.' },
};

const CASE_TABS = [
  ['case', 'Case Room', 'users'],
  ['chamber', 'Judicial Chamber', 'scale'],
  ['enforcement', 'Enforcement Station', 'shield-check'],
  ['history', 'History & Lineage', 'history'],
];

const ACTOR_LABELS = Object.fromEntries([
  ...DEBATERS.map((d) => [d.id, d.label]),
  ...JUDGES.map((j) => [j.id, j.label]),
  ...POLICE.map((p) => [p.id, p.label]),
]);

const actorLabel = (id) => ACTOR_LABELS[id] ?? cap(String(id ?? 'unknown').replace(/_/g, ' '));

function initialCourtState() {
  return {
    cases: [],
    casesLoaded: false,
    modelsInfo: null,
    detail: null,
    detailId: '',
    loadingCases: false,
    loadingDetail: false,
    casesError: '',
    detailError: '',
    searchQuery: '',
    bucketFilter: 'all',
    registerOpen: false,
    selectedActor: 'visionary',
    activeTab: 'case',
    stepLogs: [],
    advancing: false,
  };
}

let court = initialCourtState();
let readCounter = 0;

export function resetCourtState() {
  readCounter += 1;
  court = initialCourtState();
}

export function isCourtHash(hash = location.hash) {
  return hash === '#court' || hash.startsWith('#court/');
}

export function parseCourtHash(hash = location.hash) {
  if (!isCourtHash(hash)) return { caseId: '', tab: '' };
  const rest = hash.slice('#court'.length).replace(/^\/+/, '');
  if (!rest) return { caseId: '', tab: '' };
  const [rawId, rawTab = ''] = rest.split('/');
  const caseId = decodeURIComponent(rawId ?? '');
  const tab = CASE_TABS.some(([id]) => id === rawTab) ? rawTab : '';
  return { caseId, tab };
}

function canWrite(state) {
  return !(state?.prism && state?.role === 'reader');
}

function isReviewer(state) {
  return state?.role === 'reviewer';
}

function unwrap(item) {
  if (!item || typeof item !== 'object') return {};
  const payload = item.payload && typeof item.payload === 'object' ? item.payload : {};
  return {
    ...payload,
    ...item,
    actor: item.actor ?? payload.actor,
    round: item.round ?? payload.round,
    simulated: Boolean(item.simulated ?? payload.simulated),
    createdAt: item.createdAt ?? item.created_at ?? payload.createdAt,
  };
}

function normCase(c) {
  if (!c || typeof c !== 'object') return null;
  const brief = c.brief && typeof c.brief === 'object' ? c.brief : {};
  return {
    ...c,
    id: String(c.id ?? ''),
    title: c.title ?? brief.title ?? 'Untitled case',
    status: c.status ?? 'registered',
    decision: c.decision ?? c.verdict?.decision ?? null,
    score: c.score ?? c.verdict?.score ?? null,
    degraded: Boolean(c.degraded),
    simulated: Boolean(c.simulated),
    pendingConditions: Number(c.pendingConditions ?? c.pending_conditions ?? 0),
    criticalIssues: c.criticalIssues != null ? Number(c.criticalIssues) : (c.criticalRisks != null ? Number(c.criticalRisks) : null),
    createdAt: c.createdAt ?? c.created_at,
    updatedAt: c.updatedAt ?? c.updated_at,
    createdBy: c.createdBy ?? c.created_by ?? brief.createdBy,
    parentCaseId: c.parentCaseId ?? c.parent_case_id ?? brief.parentCaseId ?? null,
    reopenedCases: Array.isArray(c.reopenedCases) ? c.reopenedCases : Array.isArray(c.children) ? c.children : [],
    brief: {
      description: c.description ?? brief.description ?? '',
      objective: c.objective ?? brief.objective ?? '',
      expectedOutcome: c.expectedOutcome ?? brief.expectedOutcome ?? '',
      constraints: c.constraints ?? brief.constraints ?? '',
      deadline: c.deadline ?? brief.deadline ?? null,
      sourceIds: Array.isArray(c.sourceIds) ? c.sourceIds : Array.isArray(brief.sourceIds) ? brief.sourceIds : [],
      reason: brief.reason ?? c.reason ?? '',
      newEvidence: brief.newEvidence ?? c.newEvidence ?? '',
    },
  };
}

function classifyBucket(c) {
  if (c.status === 'closed') return 'completed';
  if (c.status === 'enforcement' || (c.status === 'verdict' && c.pendingConditions > 0)) return 'enforcement';
  if (['deliberation', 'verdict', 'incomplete'].includes(c.status)) return 'awaiting';
  return 'active';
}

function hasCriticalIssue(c) {
  if (c.criticalIssues != null) return c.criticalIssues > 0;
  return c.decision === 'REJECTED' || c.status === 'incomplete' || Boolean(c.degraded);
}

function decisionFlag(decision) {
  if (!decision) return '';
  const norm = String(decision).toUpperCase();
  const css = norm === 'APPROVED' ? 'court-flag-ok'
    : norm === 'APPROVED_WITH_CONDITIONS' ? 'court-flag-simulated'
      : norm === 'REJECTED' ? 'court-flag-stop'
        : 'court-flag-degraded';
  return `<span class="court-flag ${css}">${esc(norm.replace(/_/g, ' '))}</span>`;
}

function statusFlag(statusVal) {
  const norm = String(statusVal ?? 'registered').toLowerCase();
  const css = norm === 'closed' ? 'court-flag-ok'
    : norm === 'incomplete' ? 'court-flag-degraded'
      : norm === 'enforcement' || norm === 'verdict' ? 'court-flag-simulated'
        : 'court-flag-neutral';
  return `<span class="court-flag ${css}">${esc(cap(norm.replace(/_/g, ' ')))}</span>`;
}

function isStopEntry(entry) {
  const statusStr = String(entry?.status ?? entry?.decision ?? entry?.outcome ?? '').toUpperCase();
  return Boolean(entry?.stop || entry?.blocked || statusStr === 'STOP' || statusStr === 'BLOCKED');
}

function computeBriefingMetrics(cases) {
  let active = 0;
  let awaiting = 0;
  let enforcement = 0;
  let completed = 0;
  let critical = 0;
  let pendingConditions = 0;
  for (const item of cases) {
    const bucket = classifyBucket(item);
    if (bucket === 'active') active += 1;
    else if (bucket === 'awaiting') awaiting += 1;
    else if (bucket === 'enforcement') enforcement += 1;
    else if (bucket === 'completed') completed += 1;
    if (hasCriticalIssue(item)) critical += 1;
    pendingConditions += Number.isFinite(item.pendingConditions) ? item.pendingConditions : 0;
  }
  return { active, awaiting, enforcement, completed, critical, pendingConditions, total: cases.length };
}

function filterCases(cases, bucketFilter) {
  if (bucketFilter === 'all') return cases;
  if (bucketFilter === 'critical') return cases.filter(hasCriticalIssue);
  if (bucketFilter === 'conditions') return cases.filter((c) => c.pendingConditions > 0);
  return cases.filter((c) => classifyBucket(c) === bucketFilter);
}

function renderDocketBar(metrics) {
  if (!metrics.total) return '';
  const width = 400;
  const segments = [
    { key: 'active', count: metrics.active, cls: 'court-seg-active', label: 'Active' },
    { key: 'awaiting', count: metrics.awaiting, cls: 'court-seg-awaiting', label: 'Awaiting verdict' },
    { key: 'enforcement', count: metrics.enforcement, cls: 'court-seg-enforcement', label: 'Enforcement' },
    { key: 'completed', count: metrics.completed, cls: 'court-seg-completed', label: 'Closed' },
  ];
  let cursor = 0;
  const rects = segments.filter((s) => s.count > 0).map((seg) => {
    const segWidth = Math.max(4, Math.round((seg.count / metrics.total) * width));
    const clamped = cursor + segWidth > width ? width - cursor : segWidth;
    const html = `<rect x="${cursor}" y="0" width="${clamped}" height="16" class="${seg.cls}"><title>${esc(`${seg.label}: ${seg.count}`)}</title></rect>`;
    cursor += clamped;
    return html;
  }).join('');
  const summary = segments.map((s) => `${s.label} ${s.count}`).join(', ');
  return `<div class="court-docket-bar-wrap">
    <svg class="court-bar-svg" viewBox="0 0 ${width} 16" preserveAspectRatio="none" role="img" aria-label="${esc(`Case lifecycle breakdown of ${metrics.total} total cases: ${summary}`)}">
      <rect x="0" y="0" width="${width}" height="16" class="court-seg-track"></rect>
      ${rects}
    </svg>
    <div class="court-docket-bar-legend" aria-hidden="true">
      <span class="court-legend-item"><span class="court-swatch court-swatch-active"></span>Active (${metrics.active})</span>
      <span class="court-legend-item"><span class="court-swatch court-swatch-awaiting"></span>Awaiting verdict (${metrics.awaiting})</span>
      <span class="court-legend-item"><span class="court-swatch court-swatch-enforcement"></span>Enforcement (${metrics.enforcement})</span>
      <span class="court-legend-item"><span class="court-swatch court-swatch-completed"></span>Closed (${metrics.completed})</span>
    </div>
  </div>`;
}

function renderRegisterForm(state) {
  const sources = Array.isArray(state?.sources) ? state.sources : [];
  return `<section class="court-form-panel" aria-labelledby="court-register-heading">
    <div class="section-head">
      <div>
        <h2 id="court-register-heading">Register a case</h2>
        <p class="meta">Submit a structured proposal for multi-agent deliberation. Context stays restricted to your own department vault.</p>
      </div>
      <button type="button" class="button quiet" data-court-action="toggle-register">Close form</button>
    </div>
    <form data-court-form="register">
      <div class="field">
        <label for="court-title">Case title</label>
        <input id="court-title" name="title" type="text" required maxlength="180" placeholder="e.g. Adopt staged supplier failback policy">
      </div>
      <div class="field">
        <label for="court-description">Proposal description</label>
        <textarea id="court-description" name="description" required rows="3" maxlength="8000" placeholder="What is being proposed, and what operational change does it introduce?"></textarea>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="court-objective">Objective</label>
          <textarea id="court-objective" name="objective" required rows="2" maxlength="4000" placeholder="Measurable goal of the decision"></textarea>
        </div>
        <div class="field">
          <label for="court-outcome">Expected outcome</label>
          <textarea id="court-outcome" name="expectedOutcome" required rows="2" maxlength="4000" placeholder="Observable result if approved and enforced"></textarea>
        </div>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="court-constraints">Constraints</label>
          <textarea id="court-constraints" name="constraints" rows="2" maxlength="4000" placeholder="Security, regulatory, budget, or SLA constraints"></textarea>
        </div>
        <div class="field">
          <label for="court-deadline">Decision deadline (optional)</label>
          <input id="court-deadline" name="deadline" type="date">
        </div>
      </div>
      <fieldset>
        <legend>Own-department source selection</legend>
        <p class="hint">Only sources from your current department vault (${esc(state?.department ? deptName(state.department) : 'workspace')}) can be attached. Other departments are never accessed.</p>
        ${sources.length ? `<div class="court-source-picker">
          ${sources.map((src) => `<label class="court-source-option">
            <input type="checkbox" name="sourceIds" value="${esc(src.id)}">
            <span class="court-source-option-text">
              <strong>${esc(src.title)}</strong>
              <span class="meta">${esc(cap(src.kind ?? 'source'))}${src.project ? ` · ${esc(src.project)}` : ''} · ${esc(cap(src.status ?? 'active'))}</span>
            </span>
          </label>`).join('')}
        </div>` : '<p class="meta">No sources are currently in your vault. You can still register a case with explicit user assumptions, or <a href="#library">add a source in Knowledge Library</a>.</p>'}
      </fieldset>
      <p class="form-error" role="alert"></p>
      <div class="row-actions">
        <button class="button primary" type="submit">${courtIcon('gavel')}Register case</button>
        <button type="button" class="button quiet" data-court-action="toggle-register">Cancel</button>
      </div>
    </form>
  </section>`;
}

function renderModelsDisclosure(modelsInfo) {
  if (!modelsInfo) return '';
  const providers = Array.isArray(modelsInfo.providers) ? modelsInfo.providers : [];
  return `<details class="inspector">
    <summary>Court model registry (${providers.length} ${providers.length === 1 ? 'provider' : 'providers'}${modelsInfo.simulated ? ' · Simulated mode' : ''})</summary>
    <div>
      ${modelsInfo.simulated ? notice('warning', 'Simulated model provider active', 'Deterministic synthetic responses are active for testing. All generated records are tagged simulated.') : ''}
      ${providers.length ? `<div class="court-table-wrap"><table class="court-table">
        <thead><tr><th>Provider</th><th>Model ID</th><th>Tags</th><th>Status</th></tr></thead>
        <tbody>
          ${providers.flatMap((p) => (Array.isArray(p.models) && p.models.length ? p.models : [{ id: 'none', tags: [], status: 'unavailable' }]).map((m) => `<tr>
            <td>${esc(p.provider)}</td>
            <td><code>${esc(m.id)}</code></td>
            <td>${esc((m.tags ?? []).join(', ') || '—')}</td>
            <td>${esc(m.status ?? 'unknown')}</td>
          </tr>`)).join('')}
        </tbody>
      </table></div>` : '<p class="meta">No providers reported by the server.</p>'}
    </div>
  </details>`;
}

function renderBriefing(state) {
  const cases = court.cases;
  const metrics = computeBriefingMetrics(cases);
  const visibleCases = filterCases(cases, court.bucketFilter);
  const anySimulated = Boolean(court.modelsInfo?.simulated) || cases.some((c) => c.simulated);
  const anyDegraded = cases.some((c) => c.degraded || c.status === 'incomplete');
  const writeAllowed = canWrite(state);

  const metricButtons = [
    ['active', 'Active', metrics.active, 'Registered through evidence', false],
    ['awaiting', 'Awaiting verdict', metrics.awaiting, 'Deliberation, verdict, or incomplete', false],
    ['enforcement', 'Enforcement', metrics.enforcement, 'Active police & condition gates', false],
    ['completed', 'Closed', metrics.completed, 'Includes rejected and deferred. Outcomes are not verified.', false],
    ['critical', 'Critical issues', metrics.critical, 'Rejected, incomplete, degraded, or critical', true],
    ['conditions', 'Pending conditions', metrics.pendingConditions, 'Open reviewer verification gates', false],
  ];

  return `<section class="court-ui" aria-labelledby="court-heading">
    <div class="page-heading">
      <div>
        <h1 id="court-heading">Nexus Court</h1>
        <p>Ten-role structured deliberation, independent three-judge scoring, deterministic gate verdict, and enforcement verification.</p>
      </div>
      <div class="row-actions">
        ${writeAllowed ? `<button type="button" class="button primary" data-court-action="toggle-register" aria-expanded="${String(court.registerOpen)}">${icon('plus')}${court.registerOpen ? 'Hide form' : 'Register case'}</button>` : ''}
        <button type="button" class="button" data-court-action="refresh-briefing">${icon('history')}Refresh docket</button>
      </div>
    </div>

    ${(anySimulated || anyDegraded) ? `<div class="court-banners">
      ${anySimulated ? notice('warning', 'Simulated tribunal environment', 'One or more cases or active providers are running in deterministic simulated mode. Simulated outputs are explicitly tagged and must not be treated as live model evidence.') : ''}
      ${anyDegraded ? notice('danger', 'Degraded or incomplete cases present', 'At least one case has missing agents or an incomplete judicial panel. Missing opinions are never invented.') : ''}
    </div>` : ''}

    ${!writeAllowed ? notice('info', 'Read-only court access', 'Your current identity is a reader. You can inspect all department cases, judge assessments, and enforcement status, while contributors and reviewers register and advance cases.') : ''}

    ${court.registerOpen && writeAllowed ? renderRegisterForm(state) : ''}

    <section class="section-block" aria-labelledby="court-briefing-summary">
      <div class="section-head">
        <div>
          <h2 id="court-briefing-summary">Court Briefing</h2>
          <p class="meta">Counts computed directly from ${metrics.total} ${metrics.total === 1 ? 'case' : 'cases'} in ${esc(state?.department ? deptName(state.department) : 'your department')}.</p>
        </div>
        ${court.bucketFilter !== 'all' ? `<button type="button" class="button quiet" data-court-action="filter-bucket:all">Show all (${metrics.total})</button>` : ''}
      </div>

      <div class="court-ledger" role="group" aria-label="Briefing status filters">
        ${metricButtons.map(([key, label, value, note, critical]) => `<button type="button" class="court-metric${critical ? ' court-metric-critical' : ''}" data-court-action="filter-bucket:${key}" aria-pressed="${String(court.bucketFilter === key)}">
          <span class="court-metric-label">${esc(label)}</span>
          <span class="court-metric-value">${esc(value)}</span>
          <span class="court-metric-note">${esc(note)}</span>
        </button>`).join('')}
      </div>

      ${renderDocketBar(metrics)}
    </section>

    <section class="section-block" aria-labelledby="court-docket-title">
      <div class="section-head">
        <div>
          <h2 id="court-docket-title">Case Docket</h2>
          <p class="meta">${court.searchQuery ? `Search results for “${esc(court.searchQuery)}” · ` : ''}Showing ${visibleCases.length} of ${cases.length} cases.</p>
        </div>
      </div>

      <div class="court-toolbar">
        <form class="court-search-form" data-court-form="search">
          <div class="field">
            <label for="court-search-q">Search cases</label>
            <input id="court-search-q" name="q" type="search" value="${esc(court.searchQuery)}" placeholder="Search title, brief, or case ID">
          </div>
          <button type="submit" class="button">${icon('search')}Search</button>
          ${court.searchQuery ? `<button type="button" class="button quiet" data-court-action="clear-search">Clear</button>` : ''}
        </form>
      </div>

      ${court.casesError ? `${notice('danger', 'Unable to load court cases', court.casesError)}<div class="row-actions"><button type="button" class="button primary" data-court-action="refresh-briefing">Retry</button></div>`
        : court.loadingCases && !court.casesLoaded ? '<p class="meta" role="status">Loading court docket…</p>'
          : visibleCases.length ? `<ul class="court-docket-list">${visibleCases.map((item) => `<li class="court-docket-item">
            <div class="court-docket-head">
              <div>
                <a class="court-case-link" href="#court/${encodeURIComponent(item.id)}">${esc(item.title)}</a>
                <p class="court-mono meta">Case ${esc(item.id)}</p>
              </div>
              <div class="court-tags-row">
                ${statusFlag(item.status)}
                ${decisionFlag(item.decision)}
                ${item.score != null ? `<span class="tag court-mono">Score ${esc(item.score)}/100</span>` : ''}
                ${item.simulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
                ${item.degraded ? '<span class="court-flag court-flag-degraded">Degraded</span>' : ''}
                ${item.pendingConditions > 0 ? `<span class="court-flag court-flag-stop">${esc(item.pendingConditions)} pending ${item.pendingConditions === 1 ? 'condition' : 'conditions'}</span>` : ''}
              </div>
            </div>
            <div class="court-docket-meta">
              <span>Created ${time(item.createdAt)}</span>
              <span>Updated ${time(item.updatedAt)}</span>
              ${item.parentCaseId ? `<span>Parent case: <a href="#court/${encodeURIComponent(item.parentCaseId)}"><code>${esc(item.parentCaseId)}</code></a></span>` : ''}
            </div>
            <div class="row-actions">
              <a class="button" href="#court/${encodeURIComponent(item.id)}">Open Case Room ${icon('arrow-right')}</a>
              <a class="button quiet" href="#court/${encodeURIComponent(item.id)}/chamber">Judicial Chamber</a>
              <a class="button quiet" href="#court/${encodeURIComponent(item.id)}/enforcement">Enforcement</a>
              <a class="button quiet" href="#court/${encodeURIComponent(item.id)}/history">History</a>
            </div>
          </li>`).join('')}</ul>`
            : empty(court.searchQuery || court.bucketFilter !== 'all' ? 'No matching cases' : 'No court cases registered yet', {
              purpose: 'Nexus Court deliberates high-consequence proposals using your department’s own sources.',
              reason: court.searchQuery || court.bucketFilter !== 'all' ? 'No cases match the current search query or status filter.' : 'No cases have been registered for this department yet.',
              nextAction: writeAllowed ? 'Register a case with a proposal description, objective, expected outcome, and optional vault sources.' : 'Wait for a contributor or reviewer in your department to register a case.',
              outcome: 'Registered cases advance step by step through analysis, cross-examination, judicial verdict, and gated enforcement.',
              actionHtml: writeAllowed && !court.registerOpen ? `<button type="button" class="button primary" data-court-action="toggle-register">${icon('plus')}Register first case</button>` : '',
            })}
    </section>

    ${renderModelsDisclosure(court.modelsInfo)}
  </section>`;
}

function renderStageRail(statusVal) {
  const isIncomplete = statusVal === 'incomplete';
  const currentIdx = STAGES.findIndex((s) => s.id === statusVal);
  const steps = STAGES.map((stage, idx) => {
    let cls = '';
    if (!isIncomplete && currentIdx >= 0) {
      if (idx < currentIdx) cls = ' is-done';
      else if (idx === currentIdx) cls = ' is-current';
    }
    return `<li class="court-stage-step${cls}">
      <span class="court-mono">${idx + 1}. ${esc(stage.label)}</span>
    </li>`;
  }).join('');
  const incompleteStep = isIncomplete ? `<li class="court-stage-step is-incomplete"><span class="court-mono">! Incomplete</span></li>` : '';
  return `<ol class="court-stage-rail" aria-label="Case stage progress">${steps}${incompleteStep}</ol>`;
}

function findMissingList(detail) {
  const raw = Array.isArray(detail?.missing) ? detail.missing : [];
  return raw.map((entry) => {
    if (typeof entry === 'string') return { actor: entry, reason: 'No response recorded after bounded retry.' };
    const u = unwrap(entry);
    return { actor: u.actor ?? 'unknown', reason: u.reason ?? u.message ?? 'Missing after bounded retry.' };
  });
}

function resolveActorModel(actorId, record, invocations) {
  // Judge assessments carry the model as { provider, id }; other records as two strings.
  if (record?.model?.id) return `${record.model.provider} · ${record.model.id}`;
  if (record?.model) return record.provider ? `${record.provider} · ${record.model}` : record.model;
  const inv = invocations.find((entry) => entry.actor === actorId || entry.task === actorId);
  if (inv?.model) return inv.provider ? `${inv.provider} · ${inv.model}` : inv.model;
  return '';
}

function renderPositionInspector(debater, sub, isMissing, pastAnalysis, challenges, responses, modelLabel) {
  if (!sub) {
    return `<div class="court-inspector-panel" id="court-position-detail" tabindex="-1">
      <div class="section-head">
        <div>
          <h3>${esc(debater.label)}</h3>
          <p class="meta">${esc(debater.group)}</p>
        </div>
        <span class="court-flag ${isMissing || pastAnalysis ? 'court-flag-degraded' : 'court-flag-neutral'}">${isMissing || pastAnalysis ? 'Missing' : 'Not yet run'}</span>
      </div>
      ${notice(isMissing || pastAnalysis ? 'danger' : 'info', isMissing || pastAnalysis ? 'No position recorded' : 'Awaiting analysis step', isMissing || pastAnalysis ? 'This debater did not return a valid submission. Missing opinions are never invented; the case is marked degraded.' : 'Advance the case to generate opening positions for this role.')}
    </div>`;
  }

  const args = Array.isArray(sub.arguments) ? sub.arguments : [];
  const assumptions = Array.isArray(sub.assumptions) ? sub.assumptions : [];
  const risks = Array.isArray(sub.risks) ? sub.risks : [];
  const counterargs = Array.isArray(sub.counterarguments) ? sub.counterarguments : [];
  const relatedChallenges = challenges.filter((c) => c.from === debater.id || c.to === debater.id);
  const relatedResponses = responses.filter((r) => r.from === debater.id || r.to === debater.id);

  return `<div class="court-inspector-panel" id="court-position-detail" tabindex="-1">
    <div class="section-head">
      <div>
        <h3>${esc(debater.label)}</h3>
        <p class="meta">${esc(debater.group)}${modelLabel ? ` · Model <code>${esc(modelLabel)}</code>` : ''}</p>
      </div>
      <div class="court-tags-row">
        ${sub.recommendation ? `<span class="tag">${esc(sub.recommendation)}</span>` : ''}
        ${typeof sub.confidence === 'number' ? `<span class="tag court-mono">Self-reported confidence ${esc(sub.confidence)}</span>` : ''}
        ${sub.simulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
      </div>
    </div>

    <div>
      <h4>Opening position</h4>
      <p>${esc(sub.position || 'No position summary recorded.')}</p>
    </div>

    <div>
      <h4>Arguments (${args.length})</h4>
      ${args.length ? `<ul class="court-claim-list">${args.map((arg) => {
        const text = typeof arg === 'string' ? arg : (arg?.text ?? '');
        const refs = Array.isArray(arg?.evidenceRefs) ? arg.evidenceRefs : [];
        return `<li>${esc(text)}${refs.length ? ` <span class="court-tags-row">${refs.map((ref) => `<span class="tag court-mono">ref:${esc(ref)}</span>`).join('')}</span>` : ''}</li>`;
      }).join('')}</ul>` : '<p class="meta">None recorded.</p>'}
    </div>

    ${assumptions.length ? `<div>
      <h4>Assumptions (${assumptions.length})</h4>
      <ul class="court-plain-list">${assumptions.map((a) => `<li>${esc(typeof a === 'string' ? a : (a?.text ?? JSON.stringify(a)))}</li>`).join('')}</ul>
    </div>` : ''}

    ${counterargs.length ? `<div>
      <h4>Anticipated counterarguments (${counterargs.length})</h4>
      <ul class="court-plain-list">${counterargs.map((c) => `<li>${esc(typeof c === 'string' ? c : (c?.text ?? JSON.stringify(c)))}</li>`).join('')}</ul>
    </div>` : ''}

    <div>
      <h4>Identified risks (${risks.length})</h4>
      ${risks.length ? `<ul class="court-plain-list">${risks.map((r) => {
        const text = typeof r === 'string' ? r : (r?.text ?? '');
        const sev = typeof r === 'object' ? (r?.severity ?? '') : '';
        const cat = typeof r === 'object' ? (r?.category ?? '') : '';
        const critical = String(sev).toLowerCase() === 'critical';
        return `<li>${sev ? `<span class="court-flag ${critical ? 'court-flag-stop' : 'court-flag-neutral'}">${esc(sev)}${cat ? ` · ${esc(cat)}` : ''}</span> ` : ''}${esc(text)}</li>`;
      }).join('')}</ul>` : '<p class="meta">No risks logged by this role.</p>'}
    </div>

    ${(relatedChallenges.length || relatedResponses.length) ? `<div class="meta">Cross-examination involvement: ${relatedChallenges.length} ${relatedChallenges.length === 1 ? 'challenge' : 'challenges'}, ${relatedResponses.length} ${relatedResponses.length === 1 ? 'response' : 'responses'}.</div>` : ''}
  </div>`;
}

function renderCaseRoom(detail, state) {
  const c = normCase(detail.case);
  const submissions = (detail.submissions ?? []).map(unwrap);
  const challenges = (detail.challenges ?? []).map(unwrap);
  const responses = (detail.responses ?? []).map(unwrap);
  const evidence = (detail.evidence ?? []).map(unwrap);
  const assessments = (detail.assessments ?? []).map(unwrap);
  const invocations = (detail.invocations ?? []).map(unwrap);
  const missingList = findMissingList(detail);
  const missingActors = new Set(missingList.map((m) => m.actor));
  const subByActor = new Map(submissions.map((s) => [s.actor, s]));
  const pastAnalysis = !['registered', 'analysis'].includes(c.status);
  const writeAllowed = canWrite(state);
  const vaultSources = Array.isArray(state?.sources) ? state.sources : [];

  const activeDebater = DEBATERS.find((d) => d.id === court.selectedActor) ?? DEBATERS[0];
  const activeSub = subByActor.get(activeDebater.id);
  const activeModel = resolveActorModel(activeDebater.id, activeSub, invocations);

  // Agreement & disagreement breakdown computed strictly from real submissions & responses
  const recBuckets = new Map();
  for (const sub of submissions) {
    const rec = String(sub.recommendation ?? 'Unspecified').trim() || 'Unspecified';
    if (!recBuckets.has(rec)) recBuckets.set(rec, []);
    recBuckets.get(rec).push(actorLabel(sub.actor));
  }
  const concededCount = responses.filter((r) => Boolean(r.concedes)).length;
  const contestedCount = responses.filter((r) => !r.concedes).length;

  // Cross-exam grouped by round
  const roundsMap = new Map();
  for (const ch of challenges) {
    const r = ch.round ?? 1;
    if (!roundsMap.has(r)) roundsMap.set(r, { challenges: [], responses: [] });
    roundsMap.get(r).challenges.push(ch);
  }
  for (const resp of responses) {
    const r = resp.round ?? 1;
    if (!roundsMap.has(r)) roundsMap.set(r, { challenges: [], responses: [] });
    roundsMap.get(r).responses.push(resp);
  }
  const rounds = [...roundsMap.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));

  // All risks aggregated from submissions + assessments
  const allRisks = [
    ...submissions.flatMap((s) => (Array.isArray(s.risks) ? s.risks : []).map((r) => ({
      actor: s.actor,
      text: typeof r === 'string' ? r : (r?.text ?? ''),
      severity: typeof r === 'object' ? (r?.severity ?? 'medium') : 'medium',
      category: typeof r === 'object' ? (r?.category ?? 'general') : 'general',
    }))),
    ...assessments.flatMap((a) => (Array.isArray(a.risks) ? a.risks : []).map((r) => ({
      actor: a.actor,
      text: typeof r === 'string' ? r : (r?.text ?? ''),
      severity: typeof r === 'object' ? (r?.severity ?? 'medium') : 'medium',
      category: typeof r === 'object' ? (r?.category ?? 'general') : 'general',
    }))),
  ];
  const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
  allRisks.sort((a, b) => (sevRank[String(a.severity).toLowerCase()] ?? 9) - (sevRank[String(b.severity).toLowerCase()] ?? 9));

  return `<div class="court-ui">
    <section aria-labelledby="court-proposal-heading">
      <h2 id="court-proposal-heading">Proposal & Department Sources</h2>
      <dl class="court-brief-grid">
        <div><dt>Description</dt><dd>${esc(c.brief.description || 'Not provided')}</dd></div>
        <div><dt>Objective</dt><dd>${esc(c.brief.objective || 'Not provided')}</dd></div>
        <div><dt>Expected outcome</dt><dd>${esc(c.brief.expectedOutcome || 'Not provided')}</dd></div>
        <div><dt>Constraints</dt><dd>${esc(Array.isArray(c.brief.constraints) ? c.brief.constraints.join(', ') : (c.brief.constraints || 'None stated'))}</dd></div>
        ${c.brief.deadline ? `<div><dt>Deadline</dt><dd>${esc(c.brief.deadline)}</dd></div>` : ''}
        <div>
          <dt>Attached department sources (${c.brief.sourceIds.length})</dt>
          <dd>${c.brief.sourceIds.length ? `<ul class="court-plain-list">${c.brief.sourceIds.map((sid) => {
            const match = vaultSources.find((src) => src.id === sid);
            return `<li>${match ? `${esc(match.title)} <span class="court-mono meta">(${esc(sid)})</span>` : `<span class="court-mono">${esc(sid)}</span>`}</li>`;
          }).join('')}</ul>` : '<span class="meta">No vault sources attached.</span>'}</dd>
        </div>
      </dl>
    </section>

    <section class="court-advance-box" aria-labelledby="court-advance-heading">
      <div class="court-advance-head">
        <div>
          <h2 id="court-advance-heading">Deliberation Progress</h2>
          <p class="meta">Current stage: <strong>${esc(cap(String(c.status).replace(/_/g, ' ')))}</strong> · Each advance runs one bounded step (at most 4 model calls) and persists before returning.</p>
        </div>
        ${writeAllowed && c.status !== 'closed' ? `<button type="button" class="button primary" data-court-action="advance:${esc(c.id)}" ${court.advancing ? 'disabled aria-busy="true"' : ''}>${courtIcon('gavel')}${court.advancing ? 'Advancing stage…' : 'Advance case'}</button>` : ''}
      </div>
      ${court.stepLogs.length ? `<ol class="court-step-log" aria-live="polite">
        ${court.stepLogs.map((log, index) => `<li>
          <span class="court-mono">Step ${index + 1} → ${esc(log.status)}</span>
          <span>Ran: ${esc(log.ran?.length ? log.ran.map(actorLabel).join(', ') : 'none')}</span>
          ${log.missing?.length ? `<span class="court-flag court-flag-degraded">Missing: ${esc(log.missing.map(actorLabel).join(', '))}</span>` : ''}
          ${log.done ? '<span class="court-flag">No further steps</span>' : ''}
        </li>`).join('')}
      </ol>` : '<p class="meta">Advance logs for this session appear here after each bounded step completes.</p>'}
    </section>

    <section class="section-block" aria-labelledby="court-positions-heading">
      <div class="section-head">
        <div>
          <h2 id="court-positions-heading">Ten-Role Deliberation Positions</h2>
          <p class="meta">${submissions.length} of ${DEBATERS.length} debater positions recorded. Select any role to inspect its claims, evidence references, assumptions, and risks.</p>
        </div>
      </div>

      <div class="court-synthesis-grid" aria-label="Agreement and disagreement summary">
        <div class="court-synthesis-box">
          <h3>Stance alignment</h3>
          ${recBuckets.size ? `<ul class="court-plain-list">${[...recBuckets.entries()].map(([rec, actors]) => `<li><strong>${esc(rec)}</strong> (${actors.length}): ${esc(actors.join(', '))}</li>`).join('')}</ul>` : '<p class="meta">No opening stances submitted yet.</p>'}
          <p class="meta">Counts reflect stated recommendations only; agreement across roles is never a measure of confidence or independent truth.</p>
        </div>
        <div class="court-synthesis-box">
          <h3>Cross-examination resolution</h3>
          ${responses.length ? `<p>${concededCount} ${concededCount === 1 ? 'point conceded' : 'points conceded'} · ${contestedCount} ${contestedCount === 1 ? 'position maintained' : 'positions maintained'} across ${challenges.length} ${challenges.length === 1 ? 'challenge' : 'challenges'}.</p>` : '<p class="meta">No cross-examination exchanges recorded yet.</p>'}
        </div>
      </div>

      <div class="court-debate-layout">
        <div class="court-role-ledger" role="list" aria-label="Debater positions">
          ${DEBATERS.map((deb) => {
            const sub = subByActor.get(deb.id);
            const isMissing = missingActors.has(deb.id) || (!sub && pastAnalysis);
            const selected = deb.id === activeDebater.id;
            const conf = typeof sub?.confidence === 'number' ? sub.confidence : null;
            const riskCount = Array.isArray(sub?.risks) ? sub.risks.length : 0;
            const hasCritical = Array.isArray(sub?.risks) && sub.risks.some((r) => String(r?.severity).toLowerCase() === 'critical');
            const modelUsed = resolveActorModel(deb.id, sub, invocations);
            return `<button type="button" class="court-role-btn${isMissing ? ' court-role-btn-missing' : ''}" data-court-action="select-actor:${esc(deb.id)}" aria-pressed="${String(selected)}">
              <div>
                <div class="court-role-name">${esc(deb.label)}</div>
                <div class="court-role-group">${esc(deb.group)}${modelUsed ? ` · <code>${esc(modelUsed)}</code>` : ''}</div>
              </div>
              <div class="court-tags-row">
                ${sub ? (sub.recommendation ? `<span class="tag">${esc(sub.recommendation)}</span>` : '<span class="tag">Submitted</span>')
                  : `<span class="court-flag ${isMissing ? 'court-flag-degraded' : 'court-flag-neutral'}">${isMissing ? 'Missing' : 'Pending'}</span>`}
                ${sub?.simulated ? '<span class="court-flag court-flag-simulated">Sim</span>' : ''}
              </div>
              ${sub ? `<div class="court-role-stats">
                ${conf != null ? `<span class="meta court-mono">Stated conf ${esc(conf)}</span>` : '<span class="meta">Stated conf —</span>'}
                ${riskCount ? `<span class="court-flag ${hasCritical ? 'court-flag-stop' : 'court-flag-neutral'}">${riskCount} ${riskCount === 1 ? 'risk' : 'risks'}</span>` : ''}
              </div>` : ''}
            </button>`;
          }).join('')}
        </div>
        ${renderPositionInspector(activeDebater, activeSub, missingActors.has(activeDebater.id), pastAnalysis, challenges, responses, activeModel)}
      </div>
    </section>

    <section class="section-block" aria-labelledby="court-crossexam-heading">
      <div class="section-head">
        <div>
          <h2 id="court-crossexam-heading">Cross-Examination Timeline</h2>
          <p class="meta">Targeted challenges by disagreement across at most two rounds.</p>
        </div>
      </div>
      ${rounds.length ? rounds.map(([roundNum, group]) => `<div class="court-round-group">
        <h3>Round ${esc(roundNum)}</h3>
        <ol class="court-spine">
          ${group.challenges.map((ch) => {
            const matchResp = group.responses.find((r) => r.to === ch.from && r.from === ch.to)
              ?? group.responses.find((r) => r.from === ch.to || r.to === ch.from);
            const chModel = resolveActorModel(ch.from, ch, invocations);
            const respModel = matchResp ? resolveActorModel(matchResp.from, matchResp, invocations) : '';
            return `<li class="court-exchange">
              <div class="court-exchange-head">
                <strong>${esc(actorLabel(ch.from))} challenges ${esc(actorLabel(ch.to))}</strong>
                <div class="court-tags-row">
                  <span class="tag court-mono">Round ${esc(roundNum)}</span>
                  ${chModel ? `<span class="tag court-mono">${esc(chModel)}</span>` : ''}
                  ${ch.simulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
                </div>
              </div>
              <p>${esc(ch.point)}</p>
              ${matchResp ? `<div class="court-exchange-reply">
                <div class="court-exchange-head">
                  <strong>Reply from ${esc(actorLabel(matchResp.from))}${respModel ? ` <code class="court-mono">(${esc(respModel)})</code>` : ''}</strong>
                  <span class="court-flag ${matchResp.concedes ? 'court-flag-ok' : 'court-flag-neutral'}">${matchResp.concedes ? 'Conceded' : 'Maintained position'}</span>
                </div>
                <p>${esc(matchResp.reply)}</p>
              </div>` : '<p class="meta">No reply recorded yet.</p>'}
            </li>`;
          }).join('')}
          ${group.responses.filter((r) => !group.challenges.some((ch) => (ch.from === r.to && ch.to === r.from) || ch.to === r.from || ch.from === r.to)).map((r) => `<li class="court-exchange">
            <div class="court-exchange-head">
              <strong>Response from ${esc(actorLabel(r.from))} to ${esc(actorLabel(r.to))}</strong>
              <span class="court-flag ${r.concedes ? 'court-flag-ok' : 'court-flag-neutral'}">${r.concedes ? 'Conceded' : 'Maintained position'}</span>
            </div>
            <p>${esc(r.reply)}</p>
          </li>`).join('')}
        </ol>
      </div>`).join('') : '<p class="meta">No cross-examination challenges have run yet.</p>'}
    </section>

    <section class="section-block" aria-labelledby="court-evidence-heading">
      <div class="section-head">
        <div>
          <h2 id="court-evidence-heading">Evidence Classification</h2>
          <p class="meta">Quotes matching supplied department sources are checked by code for occurrence only; semantic support is not checked.</p>
        </div>
      </div>
      ${evidence.length ? `<div class="court-evidence-grid">
        ${evidence.map((ev) => {
          const clsKey = ev.classification ?? ev.class ?? ev.evidenceClass ?? 'model_hypothesis';
          const meta = EVIDENCE_CLASSES[clsKey] ?? EVIDENCE_CLASSES.model_hypothesis;
          return `<article class="court-evidence-row ${meta.css}">
            <div class="court-exchange-head">
              <div class="court-tags-row">
                <span class="court-flag ${meta.flagCss}">${esc(meta.label)}</span>
                ${ev.id ? `<span class="tag court-mono">${esc(ev.id)}</span>` : ''}
                ${ev.actor ? `<span class="meta">Cited by ${esc(actorLabel(ev.actor))}</span>` : ''}
                ${ev.simulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
              </div>
              ${ev.sourceId ? `<span class="court-mono meta">Source ${esc(ev.sourceId)}</span>` : ''}
            </div>
            ${ev.claim ? `<p><strong>Claim:</strong> ${esc(ev.claim)}</p>` : ''}
            ${ev.quote ? `<blockquote>${esc(ev.quote)}</blockquote>` : ev.text ? `<p>${esc(ev.text)}</p>` : ''}
            <p class="meta">${esc(meta.note)}</p>
          </article>`;
        }).join('')}
      </div>` : '<p class="meta">No classified evidence records yet. Advance past cross-examination to classify evidence.</p>'}
    </section>

    <section class="section-block" aria-labelledby="court-risks-heading">
      <h2 id="court-risks-heading">Risks & Missing Agents</h2>
      ${missingList.length ? `<div class="court-banners">
        ${missingList.map((m) => notice('danger', `Missing agent: ${actorLabel(m.actor)}`, m.reason)).join('')}
      </div>` : '<p class="meta">No missing agents reported.</p>'}
      ${allRisks.length ? `<div class="court-table-wrap"><table class="court-table">
        <thead><tr><th>Severity</th><th>Category</th><th>Raised by</th><th>Risk</th></tr></thead>
        <tbody>
          ${allRisks.map((r) => `<tr>
            <td><span class="court-flag ${String(r.severity).toLowerCase() === 'critical' ? 'court-flag-stop' : 'court-flag-neutral'}">${esc(r.severity)}</span></td>
            <td>${esc(r.category)}</td>
            <td>${esc(actorLabel(r.actor))}</td>
            <td>${esc(r.text)}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : '<p class="meta">No risks recorded yet.</p>'}
    </section>
  </div>`;
}

function renderJudgeCard(judgeMeta, assessment, isMissing, invocations = []) {
  if (!assessment) {
    return `<article class="court-judge-card${isMissing ? ' is-missing' : ''}">
      <div class="court-judge-head">
        <div>
          <h3>${esc(judgeMeta.label)}</h3>
          <p class="meta">${esc(judgeMeta.focus)}</p>
        </div>
        <span class="court-flag ${isMissing ? 'court-flag-degraded' : 'court-flag-neutral'}">${isMissing ? 'Missing judge' : 'Pending'}</span>
      </div>
      <p>${isMissing ? 'This judge did not return an assessment after bounded retry and fallback. An official verdict cannot be issued.' : 'Advance the case to deliberation to receive this judge’s independent assessment.'}</p>
    </article>`;
  }

  const subscores = assessment.subscores ?? {};
  const axes = [
    ['evidence', 'Evidence (30%)', subscores.evidence],
    ['technical', 'Technical (30%)', subscores.technical],
    ['strategic', 'Strategic (25%)', subscores.strategic],
    ['execution', 'Execution (15%)', subscores.execution],
  ];
  const risks = Array.isArray(assessment.risks) ? assessment.risks : [];
  const conditions = Array.isArray(assessment.conditions) ? assessment.conditions : [];
  const modelLabel = resolveActorModel(judgeMeta.id, assessment, invocations);

  return `<article class="court-judge-card">
    <div class="court-judge-head">
      <div>
        <h3>${esc(judgeMeta.label)}</h3>
        <p class="meta">${esc(judgeMeta.focus)}</p>
        ${modelLabel ? `<p class="court-mono meta">Model: ${esc(modelLabel)}</p>` : ''}
      </div>
      <div class="court-tags-row">
        ${decisionFlag(assessment.decision)}
        ${assessment.simulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
      </div>
    </div>

    <div class="row-actions">
      <span class="court-score-figure">${assessment.score != null ? `${esc(assessment.score)} / 100` : '—'}</span>
      ${assessment.confidence != null ? `<span class="tag court-mono">Self-reported confidence ${esc(assessment.confidence)}</span>` : ''}
    </div>

    <div class="court-subscores" aria-label="${esc(`${judgeMeta.label} subscores`)}">
      ${axes.map(([, label, val]) => {
        const num = typeof val === 'number' ? Math.max(0, Math.min(100, val)) : null;
        const barW = num != null ? Math.round((num / 100) * 240) : 0;
        const low = num != null && num < 50;
        return `<div class="court-subscore-row">
          <span>${esc(label)}</span>
          <span class="court-mono">${num != null ? esc(num) : '—'}</span>
          <svg class="court-subscore-svg" viewBox="0 0 240 10" preserveAspectRatio="none" aria-hidden="true">
            <rect x="0" y="2" width="240" height="6" rx="3" class="court-subscore-track"></rect>
            ${num != null ? `<rect x="0" y="2" width="${barW}" height="6" rx="3" class="${low ? 'court-subscore-fill-low' : 'court-subscore-fill'}"></rect>` : ''}
          </svg>
        </div>`;
      }).join('')}
    </div>

    ${assessment.evidenceSummary ? `<div><h4>Evidence summary</h4><p>${esc(assessment.evidenceSummary)}</p></div>` : ''}
    ${assessment.strongestFor ? `<div><h4>Strongest case for</h4><p>${esc(assessment.strongestFor)}</p></div>` : ''}
    ${assessment.strongestAgainst ? `<div><h4>Strongest case against</h4><p>${esc(assessment.strongestAgainst)}</p></div>` : ''}
    ${risks.length ? `<div><h4>Risks</h4><ul class="court-plain-list">${risks.map((r) => `<li>${esc(typeof r === 'string' ? r : (r?.text ?? JSON.stringify(r)))}</li>`).join('')}</ul></div>` : ''}
    ${conditions.length ? `<div><h4>Proposed conditions</h4><ul class="court-plain-list">${conditions.map((cond) => `<li>${esc(typeof cond === 'string' ? cond : (cond?.text ?? JSON.stringify(cond)))}</li>`).join('')}</ul></div>` : ''}
    ${assessment.nextAction ? `<p class="meta"><strong>Next action:</strong> ${esc(assessment.nextAction)}</p>` : ''}
  </article>`;
}

function renderJudicialChamber(detail) {
  const c = normCase(detail.case);
  const assessments = (detail.assessments ?? []).map(unwrap);
  const invocations = (detail.invocations ?? []).map(unwrap);
  const byActor = new Map(assessments.map((a) => [a.actor, a]));
  const missingActors = new Set(findMissingList(detail).map((m) => m.actor));
  const verdictRaw = detail.verdict ? unwrap(detail.verdict) : null;
  const decisionUpper = String(verdictRaw?.decision ?? '').toUpperCase();
  const isRejected = decisionUpper === 'REJECTED';
  const numericScores = assessments.map((a) => a.score).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const scoreSpread = numericScores.length >= 2 ? Math.max(...numericScores) - Math.min(...numericScores) : null;

  return `<div class="court-ui">
    <section aria-labelledby="court-judges-heading">
      <div class="section-head">
        <div>
          <h2 id="court-judges-heading">Independent Judicial Assessments</h2>
          <p class="meta">Each judge receives the case record independently, never each other’s assessments. Weights: Evidence 30, Technical 30, Strategic 25, Execution 15. Hosted models may share one provider; role agreement never measures confidence.</p>
        </div>
        ${scoreSpread != null ? `<span class="court-flag ${scoreSpread >= 30 ? 'court-flag-degraded' : 'court-flag-neutral'} court-mono">Judge spread ${esc(scoreSpread)} pts${scoreSpread >= 30 ? ' (≥30 → DEFERRED)' : ''}</span>` : ''}
      </div>
      <div class="court-judges-grid">
        ${JUDGES.map((j) => renderJudgeCard(j, byActor.get(j.id), missingActors.has(j.id) || (c.status === 'incomplete' && !byActor.has(j.id)), invocations)).join('')}
      </div>
    </section>

    <section aria-labelledby="court-verdict-heading">
      ${verdictRaw ? `<div class="court-verdict-seal${isRejected ? ' is-rejected' : ''}">
        <span class="court-verdict-eyebrow">Official Verdict · Deterministic Gate</span>
        <div class="court-verdict-top">
          <div>
            <h2 id="court-verdict-heading" class="court-verdict-decision">${esc(String(verdictRaw.decision ?? 'UNKNOWN').replace(/_/g, ' '))}</h2>
            ${verdictRaw.simulated ? '<span class="court-flag court-flag-simulated">Simulated verdict</span>' : ''}
          </div>
          <div class="court-verdict-score">${verdictRaw.score != null ? `Weighted score ${esc(verdictRaw.score)} / 100` : ''}</div>
        </div>

        ${verdictRaw.gate ? `<div class="court-verdict-gate">
          <strong>Deciding rule (code):</strong> ${esc(verdictRaw.gate)}
        </div>` : ''}

        ${verdictRaw.judgeScores && Object.keys(verdictRaw.judgeScores).length ? `<p class="meta">Recorded judge scores: ${Object.entries(verdictRaw.judgeScores).map(([k, v]) => `${esc(actorLabel(k))}: ${esc(v)}`).join(' · ')}</p>` : ''}

        <div class="court-verdict-columns">
          <div class="court-verdict-box">
            <h3>Approved arguments (${(verdictRaw.approvedArguments ?? []).length})</h3>
            ${(verdictRaw.approvedArguments ?? []).length ? `<ul class="court-plain-list">${verdictRaw.approvedArguments.map((a) => `<li>${esc(typeof a === 'string' ? a : (a?.text ?? JSON.stringify(a)))}</li>`).join('')}</ul>` : '<p class="meta">None listed.</p>'}
          </div>
          <div class="court-verdict-box">
            <h3>Rejected arguments (${(verdictRaw.rejectedArguments ?? []).length})</h3>
            ${(verdictRaw.rejectedArguments ?? []).length ? `<ul class="court-plain-list">${verdictRaw.rejectedArguments.map((a) => `<li>${esc(typeof a === 'string' ? a : (a?.text ?? JSON.stringify(a)))}</li>`).join('')}</ul>` : '<p class="meta">None listed.</p>'}
          </div>
        </div>

        ${(verdictRaw.dissent ?? []).length ? `<div class="court-verdict-box">
          <h3>Judicial dissent</h3>
          <ul class="court-plain-list">${verdictRaw.dissent.map((d) => `<li>${esc(typeof d === 'string' ? d : (d?.text ?? `${d?.actor ? `${actorLabel(d.actor)}: ` : ''}${d?.reason ?? d?.point ?? JSON.stringify(d)}`))}</li>`).join('')}</ul>
        </div>` : ''}

        ${(verdictRaw.conditions ?? []).length ? `<div class="court-verdict-box">
          <h3>Binding verdict conditions (${verdictRaw.conditions.length})</h3>
          <ul class="court-plain-list">${verdictRaw.conditions.map((cond) => `<li><code class="court-mono">${esc(cond.id ?? '')}</code> ${esc(cond.text ?? cond)}${cond.verification ? ` <span class="meta">(Required evidence: ${esc(cond.verification)})</span>` : ''}</li>`).join('')}</ul>
        </div>` : ''}

        <div class="court-verdict-columns">
          ${(verdictRaw.scope ?? []).length ? `<div class="court-verdict-box">
            <h3>Authorized scope</h3>
            <ul class="court-plain-list">${verdictRaw.scope.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          </div>` : ''}
          ${(verdictRaw.acceptanceCriteria ?? []).length ? `<div class="court-verdict-box">
            <h3>Acceptance criteria</h3>
            <ul class="court-plain-list">${verdictRaw.acceptanceCriteria.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          </div>` : ''}
          ${(verdictRaw.reopening ?? []).length ? `<div class="court-verdict-box">
            <h3>Reopening triggers</h3>
            <ul class="court-plain-list">${verdictRaw.reopening.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          </div>` : ''}
        </div>
      </div>` : c.status === 'incomplete' ? notice('danger', 'No official verdict — case incomplete', 'One or more judges failed to report after bounded retry and fallback, so the deterministic verdict rule did not execute.')
        : empty('Official verdict not yet issued', {
          purpose: 'The official verdict is computed deterministically by code from all three independent judge assessments.',
          reason: `Case is currently in stage “${cap(String(c.status).replace(/_/g, ' '))}”.`,
          nextAction: 'Advance the case through analysis, cross-examination, evidence classification, and deliberation.',
          outcome: 'Code gates enforce critical risk, weighted score, evidence threshold, and binding conditions.',
        })}
    </section>
  </div>`;
}

function mergeConditions(detail) {
  const map = new Map();
  const verdictConds = detail?.verdict ? unwrap(detail.verdict).conditions : [];
  for (const vc of Array.isArray(verdictConds) ? verdictConds : []) {
    if (!vc || typeof vc !== 'object') continue;
    map.set(String(vc.id), { ...vc });
  }
  for (const raw of Array.isArray(detail?.conditions) ? detail.conditions : []) {
    const cond = unwrap(raw);
    const id = String(cond.id ?? cond.conditionId ?? '');
    if (!id) continue;
    map.set(id, { ...(map.get(id) ?? {}), ...cond, id });
  }
  return [...map.values()];
}

function renderEnforcementStation(detail, state) {
  const c = normCase(detail.case);
  const verdict = detail.verdict ? unwrap(detail.verdict) : null;
  const conditions = mergeConditions(detail);
  const tasks = (detail.tasks ?? []).map(unwrap);
  const inspections = (detail.inspections ?? []).map(unwrap);
  const decisionUpper = String(verdict?.decision ?? '').toUpperCase();
  const emptyScopeStop = ['APPROVED', 'APPROVED_WITH_CONDITIONS'].includes(decisionUpper) && (!Array.isArray(verdict?.scope) || verdict.scope.length === 0);
  const emptyConditionsStop = decisionUpper === 'APPROVED_WITH_CONDITIONS' && conditions.length === 0;
  const stopInspections = inspections.filter(isStopEntry);
  const stopConditions = conditions.filter((cond) => isStopEntry(cond) || (!cond.satisfied && !['satisfied', 'passed', 'attested'].includes(String(cond.status ?? '').toLowerCase()) && c.status === 'enforcement'));
  const reviewer = isReviewer(state);
  const isCaseCreator = Boolean(c.createdBy && state?.actor && c.createdBy === state.actor);
  const canAttest = reviewer && !isCaseCreator;
  const noTasksExpected = ['REJECTED', 'DEFERRED'].includes(decisionUpper) || emptyScopeStop || emptyConditionsStop;

  const stopReasons = [
    ...stopInspections.map((s) => s.reason ?? s.message ?? s.summary ?? `${actorLabel(s.actor)} reported STOP.`),
    ...(emptyScopeStop ? ['Approving verdict has an empty scope (fail-closed STOP).'] : []),
    ...(emptyConditionsStop ? ['APPROVED_WITH_CONDITIONS verdict has no conditions (fail-closed STOP).'] : []),
    ...(c.status === 'enforcement' && stopConditions.length && !stopInspections.length ? [`${stopConditions.length} binding condition(s) lack reviewer attestation. The case cannot close until attested.`] : []),
  ];

  return `<div class="court-ui">
    ${stopReasons.length ? `<div class="court-stop-banner" role="alert">
      ${courtIcon('shield-alert')}
      <div>
        <strong>STOP — Enforcement gate blocking closure</strong>
        <p>${stopReasons.map((r) => esc(r)).join(' ')}</p>
      </div>
    </div>` : ''}

    <section aria-labelledby="court-police-heading">
      <div class="section-head">
        <div>
          <h2 id="court-police-heading">Deterministic Police Gates</h2>
          <p class="meta">Scope, compliance, and execution checks are enforced by code gates. Models may explain, never decide.</p>
        </div>
      </div>

      <div class="court-police-grid">
        ${POLICE.map((pol) => {
          const entries = inspections.filter((i) => i.actor === pol.id || i.gate === pol.id);
          const failClosedStop = pol.id === 'scope_police' && (emptyScopeStop || emptyConditionsStop);
          const hasStop = failClosedStop || entries.some(isStopEntry) || (pol.id === 'execution_police' && c.status === 'enforcement' && stopConditions.length > 0);
          const latest = entries[entries.length - 1];
          const statusLabel = hasStop ? 'STOP' : latest ? String(latest.status ?? latest.decision ?? 'Recorded').toUpperCase() : (noTasksExpected ? 'No tasks' : 'Pending');
          return `<article class="court-police-card${hasStop ? ' is-stop' : ''}">
            <div class="court-exchange-head">
              <h3>${esc(pol.label)}</h3>
              <span class="court-flag ${hasStop ? 'court-flag-stop' : latest ? 'court-flag-ok' : 'court-flag-neutral'}">${esc(statusLabel)}</span>
            </div>
            <p class="meta">${esc(pol.focus)}</p>
            ${failClosedStop ? `<p class="meta"><strong>STOP:</strong> ${emptyScopeStop ? 'Empty scope on approving verdict.' : 'Conditional approval has zero conditions.'}</p>` : ''}
            ${entries.length ? `<ul class="court-plain-list">${entries.map((e) => `<li>${esc(e.summary ?? e.reason ?? e.message ?? JSON.stringify(e))}</li>`).join('')}</ul>` : '<p class="meta">No gate inspection records yet.</p>'}
          </article>`;
        }).join('')}
      </div>
    </section>

    <section class="section-block" aria-labelledby="court-tasks-heading">
      <h2 id="court-tasks-heading">Authorized Scope & Enforcement Tasks</h2>
      ${noTasksExpected ? notice('info', emptyScopeStop || emptyConditionsStop ? 'Fail-closed STOP: no tasks issued' : `Verdict is ${decisionUpper}`, 'Rejected, deferred, empty-scope, or empty-condition verdicts create no enforcement tasks.') : ''}
      ${tasks.length ? `<ul class="court-docket-list">${tasks.map((t) => `<li class="court-docket-item">
        <div class="court-docket-head">
          <strong>${esc(t.title ?? t.text ?? t.description ?? 'Task')}</strong>
          <div class="court-tags-row">
            ${t.status ? statusFlag(t.status) : ''}
            ${t.scope ? `<span class="tag">${esc(t.scope)}</span>` : ''}
          </div>
        </div>
        ${t.description && t.title ? `<p>${esc(t.description)}</p>` : ''}
      </li>`).join('')}</ul>` : !noTasksExpected ? '<p class="meta">No enforcement tasks issued yet.</p>' : ''}
    </section>

    <section class="section-block" aria-labelledby="court-conditions-heading">
      <div class="section-head">
        <div>
          <h2 id="court-conditions-heading">Binding Conditions & Attestation</h2>
          <p class="meta">The application never runs tests itself. An authorized reviewer (other than the case creator) attests required evidence; attestation is not independent verification.</p>
        </div>
      </div>

      ${!reviewer ? notice('info', 'Reviewer role required for attestation', 'Only an authorized reviewer (other than the case creator) can attest condition evidence to clear execution STOP gates.')
        : isCaseCreator ? notice('warning', 'Separation of duties', 'You created this case, so you cannot attest its conditions. Another reviewer must submit condition attestation.') : ''}

      ${conditions.length ? `<div class="court-evidence-grid">
        ${conditions.map((cond) => {
          const condStatus = String(cond.status ?? (cond.satisfied ? 'satisfied' : 'pending')).toLowerCase();
          const satisfied = cond.satisfied === true || ['satisfied', 'passed', 'attested'].includes(condStatus);
          const isStop = !satisfied && (isStopEntry(cond) || c.status === 'enforcement');
          const recordedEvidence = cond.evidence ?? cond.testEvidence ?? null;
          const attestedRole = cond.attestedBy ?? cond.submittedBy ?? recordedEvidence?.attestedBy ?? recordedEvidence?.submittedBy ?? recordedEvidence?.role ?? 'reviewer';
          const reqType = cond.requiredType ?? cond.evidenceType ?? cond.kind ?? '';
          return `<article class="court-condition-card${isStop ? ' is-stop' : satisfied ? ' is-satisfied' : ''}">
            <div class="court-exchange-head">
              <div>
                <span class="court-mono meta">Condition ${esc(cond.id)}${reqType ? ` · Required type: ${esc(reqType)}` : ''}</span>
                <h3>${esc(cond.text ?? 'Condition')}</h3>
              </div>
              <span class="court-flag ${satisfied ? 'court-flag-ok' : isStop ? 'court-flag-stop' : 'court-flag-simulated'}">${satisfied ? `Attested by ${esc(attestedRole)}, not independently verified` : isStop ? 'STOP · Unattested' : 'Pending'}</span>
            </div>
            ${cond.verification ? `<p><strong>Required evidence:</strong> ${esc(cond.verification)}</p>` : ''}
            ${recordedEvidence ? `<div class="court-exchange-reply">
              <strong>Attested by ${esc(attestedRole)}, not independently verified (${esc(recordedEvidence.kind ?? 'evidence')})</strong>
              <p>${esc(recordedEvidence.summary ?? '')}</p>
              ${recordedEvidence.reference ? `<p class="court-mono meta">Reference: ${esc(recordedEvidence.reference)}</p>` : ''}
            </div>` : ''}
            ${canAttest && !satisfied ? `<form data-court-form="condition-evidence" data-case-id="${esc(c.id)}" data-condition-id="${esc(cond.id)}">
              <div class="form-grid">
                <div class="field">
                  <label for="ev-kind-${esc(cond.id)}">Evidence type</label>
                  <select id="ev-kind-${esc(cond.id)}" name="kind" required>
                    <option value="test_result">Test result</option>
                    <option value="security_review">Security review</option>
                    <option value="compliance_check">Compliance check</option>
                    <option value="audit_record">Audit record</option>
                    <option value="document_reference">Document reference</option>
                  </select>
                </div>
                <div class="field">
                  <label for="ev-ref-${esc(cond.id)}">Reference ID or URI</label>
                  <input id="ev-ref-${esc(cond.id)}" name="reference" type="text" required maxlength="300" placeholder="e.g. CI-run-4821 or PR #42">
                </div>
              </div>
              <div class="field">
                <label for="ev-sum-${esc(cond.id)}">Attestation summary</label>
                <textarea id="ev-sum-${esc(cond.id)}" name="summary" required rows="2" maxlength="2000" placeholder="Summarize what was reviewed and observed"></textarea>
              </div>
              <p class="form-error" role="alert"></p>
              <div class="row-actions">
                <button type="submit" class="button primary">${icon('check')}Submit condition attestation</button>
              </div>
            </form>` : ''}
          </article>`;
        }).join('')}
      </div>` : '<p class="meta">No conditions attached to this case.</p>'}
    </section>
  </div>`;
}

function renderHistory(detail, state) {
  const c = normCase(detail.case);
  const invocations = (detail.invocations ?? []).map(unwrap);
  const audit = (detail.audit ?? []).map(unwrap);
  const childCases = [
    ...(c.reopenedCases ?? []).map(normCase).filter(Boolean),
    ...court.cases.filter((other) => other.parentCaseId === c.id && !(c.reopenedCases ?? []).some((rc) => rc.id === other.id)),
  ];
  const writeAllowed = canWrite(state);
  const sources = Array.isArray(state?.sources) ? state.sources : [];
  const verdictDecision = String(detail?.verdict ? unwrap(detail.verdict).decision : c.decision ?? '').toUpperCase();
  const rejectedRequiresReviewer = verdictDecision === 'REJECTED' && !isReviewer(state);
  const canReopen = writeAllowed && !rejectedRequiresReviewer && ['verdict', 'enforcement', 'closed', 'incomplete'].includes(c.status);

  return `<div class="court-ui">
    <section aria-labelledby="court-lineage-heading">
      <h2 id="court-lineage-heading">Case Lineage</h2>
      <div class="court-brief-grid">
        <div>
          <dt>Parent case</dt>
          <dd>${c.parentCaseId ? `<a href="#court/${encodeURIComponent(c.parentCaseId)}">Open parent case <code class="court-mono">${esc(c.parentCaseId)}</code></a>` : '<span class="meta">Original root case (no parent).</span>'}</dd>
        </div>
        <div>
          <dt>Reopened child cases (${childCases.length})</dt>
          <dd>${childCases.length ? `<ul class="court-plain-list">${childCases.map((ch) => `<li><a href="#court/${encodeURIComponent(ch.id)}">${esc(ch.title)}</a> <span class="court-mono meta">(${esc(ch.id)})</span></li>`).join('')}</ul>` : '<span class="meta">No reopened child cases recorded.</span>'}</dd>
        </div>
        ${c.brief.reason ? `<div><dt>Reopening reason</dt><dd>${esc(c.brief.reason)}</dd></div>` : ''}
        ${c.brief.newEvidence ? `<div><dt>New evidence cited on reopen</dt><dd>${esc(c.brief.newEvidence)}</dd></div>` : ''}
      </div>
    </section>

    ${canReopen ? `<section class="court-form-panel" aria-labelledby="court-reopen-heading">
      <div>
        <h2 id="court-reopen-heading">Reopen Case as Linked Child</h2>
        <p class="meta">Stored arguments and verdicts are immutable. Reopening creates a new linked case with new evidence while preserving this record.</p>
      </div>
      <form data-court-form="reopen" data-case-id="${esc(c.id)}">
        <div class="field">
          <label for="court-reopen-reason">Reason for reopening</label>
          <textarea id="court-reopen-reason" name="reason" required rows="2" maxlength="2000" placeholder="What changed or triggered a reopening criterion?"></textarea>
        </div>
        <div class="field">
          <label for="court-reopen-evidence">New evidence</label>
          <textarea id="court-reopen-evidence" name="newEvidence" required rows="3" maxlength="6000" placeholder="Describe the new evidence or changed condition"></textarea>
        </div>
        ${sources.length ? `<fieldset>
          <legend>Attach own-department sources (optional)</legend>
          <div class="court-source-picker">
            ${sources.map((src) => `<label class="court-source-option">
              <input type="checkbox" name="sourceIds" value="${esc(src.id)}">
              <span class="court-source-option-text"><strong>${esc(src.title)}</strong><span class="meta">${esc(cap(src.kind ?? 'source'))}</span></span>
            </label>`).join('')}
          </div>
        </fieldset>` : ''}
        <p class="form-error" role="alert"></p>
        <div class="row-actions">
          <button type="submit" class="button primary">${icon('history')}Reopen as new case</button>
        </div>
      </form>
    </section>` : rejectedRequiresReviewer ? notice('warning', 'Reviewer required to reopen', 'Reopening a rejected case requires an authorized reviewer.') : ''}

    <section class="section-block" aria-labelledby="court-audit-heading">
      <h2 id="court-audit-heading">Immutable Audit Log (${audit.length})</h2>
      ${audit.length ? `<ul class="events">${audit.map((entry) => `<li class="event">
        ${icon('file-text')}
        <div class="list-main">
          <strong>${esc(entry.action ?? entry.event ?? entry.summary ?? 'Audit event')}</strong>
          <p class="meta">${entry.actor ? `${esc(actorLabel(entry.actor))} · ` : ''}${time(entry.at ?? entry.createdAt)}</p>
          ${entry.message || entry.detail ? `<p>${esc(entry.message ?? entry.detail)}</p>` : ''}
        </div>
      </li>`).join('')}</ul>` : '<p class="meta">No audit entries recorded yet.</p>'}
    </section>

    <section class="section-block" aria-labelledby="court-invocations-heading">
      <h2 id="court-invocations-heading">Model Invocations (${invocations.length})</h2>
      ${invocations.length ? `<div class="court-table-wrap"><table class="court-table">
        <thead><tr><th>Task / Actor</th><th>Provider</th><th>Model</th><th>Outcome</th><th>Duration</th><th>Tokens</th><th>Retries</th><th>Fallback</th></tr></thead>
        <tbody>
          ${invocations.map((inv) => `<tr>
            <td>${esc(actorLabel(inv.actor ?? inv.task ?? 'task'))}</td>
            <td>${esc(inv.provider ?? '—')}</td>
            <td><code>${esc(inv.model ?? '—')}</code></td>
            <td>${esc(inv.outcome ?? '—')}</td>
            <td class="court-mono">${inv.durationMs != null ? `${esc(inv.durationMs)} ms` : inv.duration != null ? `${esc(inv.duration)} ms` : '—'}</td>
            <td class="court-mono">${inv.tokens != null ? esc(inv.tokens) : '—'}</td>
            <td class="court-mono">${inv.retries != null ? esc(inv.retries) : '0'}</td>
            <td>${inv.fallback ? esc(String(inv.fallback)) : 'No'}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : '<p class="meta">No model invocation logs recorded yet.</p>'}
    </section>
  </div>`;
}

function renderCaseDetail(state, parsed) {
  if (court.detailError) {
    return `<section class="court-ui">
      <div class="court-breadcrumb"><a class="button quiet" href="#court">← Back to Court Briefing</a></div>
      ${notice('danger', 'Unable to load case', court.detailError)}
      <div class="row-actions"><button type="button" class="button primary" data-court-action="refresh-case:${esc(parsed.caseId)}">Retry</button></div>
    </section>`;
  }
  const detail = court.detail;
  if (!detail || court.detailId !== parsed.caseId) {
    return `<section class="court-ui">
      <div class="court-breadcrumb"><a class="button quiet" href="#court">← Back to Court Briefing</a></div>
      <p class="meta" role="status">Loading case ${esc(parsed.caseId)}…</p>
    </section>`;
  }

  const c = normCase(detail.case);
  const missing = findMissingList(detail);
  const anySimulated = c.simulated
    || (detail.submissions ?? []).some((s) => unwrap(s).simulated)
    || (detail.assessments ?? []).some((a) => unwrap(a).simulated)
    || Boolean(detail.verdict && unwrap(detail.verdict).simulated);
  const isDegraded = c.degraded || missing.length > 0 || c.status === 'incomplete';
  const activeTab = parsed.tab || 'case';

  const tabBody = activeTab === 'chamber' ? renderJudicialChamber(detail)
    : activeTab === 'enforcement' ? renderEnforcementStation(detail, state)
      : activeTab === 'history' ? renderHistory(detail, state)
        : renderCaseRoom(detail, state);

  return `<section class="court-ui" aria-labelledby="court-case-title">
    <div class="court-breadcrumb">
      <a class="button quiet" href="#court">← Back to Court Briefing</a>
      <button type="button" class="button" data-court-action="refresh-case:${esc(c.id)}">${icon('history')}Refresh case</button>
    </div>

    <header class="court-case-header">
      <div class="court-tags-row">
        ${statusFlag(c.status)}
        ${decisionFlag(c.decision ?? detail.verdict?.decision)}
        ${anySimulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
        ${isDegraded ? '<span class="court-flag court-flag-degraded">Degraded</span>' : ''}
        ${c.parentCaseId ? `<span class="tag">Reopened from <a href="#court/${encodeURIComponent(c.parentCaseId)}"><code>${esc(c.parentCaseId)}</code></a></span>` : ''}
      </div>
      <h1 id="court-case-title">${esc(c.title)}</h1>
      <p class="meta court-mono">Case ${esc(c.id)} · Created ${time(c.createdAt)}${c.createdBy ? ` by ${esc(c.createdBy)}` : ''} · Updated ${time(c.updatedAt)}</p>
      ${renderStageRail(c.status)}
    </header>

    ${(anySimulated || isDegraded) ? `<div class="court-banners">
      ${anySimulated ? notice('warning', 'Simulated output present', 'Records in this case were produced by deterministic simulation rather than live language models.') : ''}
      ${isDegraded ? notice('danger', c.status === 'incomplete' ? 'Case incomplete — missing judge' : 'Degraded deliberation — missing agent(s)', missing.length ? `Missing: ${missing.map((m) => actorLabel(m.actor)).join(', ')}. Missing opinions are never invented.` : 'One or more agents did not complete; opinions are never invented.') : ''}
    </div>` : ''}

    <nav class="court-tabs" aria-label="Case rooms">
      <ul>
        ${CASE_TABS.map(([id, label, glyph]) => {
          const href = `#court/${encodeURIComponent(c.id)}${id === 'case' ? '' : `/${id}`}`;
          return `<li><a class="court-tab" href="${href}" data-court-tab="${id}" ${activeTab === id ? 'aria-current="page"' : ''}>${courtIcon(glyph)}${esc(label)}</a></li>`;
        }).join('')}
      </ul>
    </nav>

    ${tabBody}
  </section>`;
}

export function renderCourtView(state, hash = location.hash) {
  const parsed = parseCourtHash(hash);
  const inner = parsed.caseId ? renderCaseDetail(state, parsed) : renderBriefing(state);
  return `<div id="court-workspace">${inner}</div>`;
}

function revealCurrentCourtTab() {
  const list = document.querySelector('.court-tabs ul');
  const tab = list?.querySelector('[aria-current="page"]');
  if (!tab) return;
  const start = tab.parentElement.offsetLeft - list.offsetLeft;
  const end = start + tab.parentElement.offsetWidth;
  if (start < list.scrollLeft || end > list.scrollLeft + list.clientWidth) {
    list.scrollLeft = Math.max(0, (start + end - list.clientWidth) / 2);
  }
}

function redrawCourt(state, hash = location.hash) {
  const target = document.querySelector('#court-workspace');
  if (!target) return;
  const parsed = parseCourtHash(hash);
  target.innerHTML = parsed.caseId ? renderCaseDetail(state, parsed) : renderBriefing(state);
  revealCurrentCourtTab();
}

async function fetchCases(api, identity, query = '') {
  const read = ++readCounter;
  court.loadingCases = true;
  court.casesError = '';
  const suffix = query ? `?q=${encodeURIComponent(query)}` : '';
  try {
    const [casesRes, modelsRes] = await Promise.all([
      api(`court/cases${suffix}`, { identity }),
      court.modelsInfo ? Promise.resolve(court.modelsInfo) : api('court/models', { identity }).catch(() => null),
    ]);
    if (identity.signal.aborted || read !== readCounter) return;
    court.cases = (Array.isArray(casesRes?.cases) ? casesRes.cases : []).map(normCase).filter(Boolean);
    court.casesLoaded = true;
    if (modelsRes) court.modelsInfo = modelsRes;
  } catch (error) {
    if (identity.signal.aborted || error.name === 'AbortError' || read !== readCounter) return;
    court.casesError = error.message;
  } finally {
    if (read === readCounter) court.loadingCases = false;
  }
}

async function fetchCaseDetail(api, identity, caseId) {
  const read = ++readCounter;
  court.loadingDetail = true;
  court.detailError = '';
  try {
    const [detailRes, modelsRes] = await Promise.all([
      api(`court/cases/${encodeURIComponent(caseId)}`, { identity }),
      court.modelsInfo ? Promise.resolve(court.modelsInfo) : api('court/models', { identity }).catch(() => null),
    ]);
    if (identity.signal.aborted || read !== readCounter) return;
    court.detail = detailRes;
    court.detailId = caseId;
    if (modelsRes) court.modelsInfo = modelsRes;
    const subs = (detailRes?.submissions ?? []).map(unwrap);
    if (subs.length && !subs.some((s) => s.actor === court.selectedActor)) {
      court.selectedActor = subs[0].actor;
    }
  } catch (error) {
    if (identity.signal.aborted || error.name === 'AbortError' || read !== readCounter) return;
    court.detailError = error.message;
  } finally {
    if (read === readCounter) court.loadingDetail = false;
  }
}

export async function mountCourt({ state, hash = location.hash, api, identity }) {
  if (!state?.court?.available) return;
  const parsed = parseCourtHash(hash);
  if (parsed.caseId) {
    if (court.detailId !== parsed.caseId) {
      court.detail = null;
      court.detailId = '';
      court.stepLogs = [];
      court.selectedActor = 'visionary';
    }
    court.activeTab = parsed.tab || 'case';
    redrawCourt(state, hash);
    await fetchCaseDetail(api, identity, parsed.caseId);
    if (!identity.signal.aborted) redrawCourt(state, hash);
    return;
  }
  await fetchCases(api, identity, court.searchQuery);
  if (!identity.signal.aborted) redrawCourt(state, hash);
}

export async function handleCourtClick(buttonEl, { state, api, notify, identity }) {
  const raw = buttonEl.dataset.courtAction ?? '';
  const [action, arg = ''] = raw.split(':');
  switch (action) {
    case 'toggle-register':
      court.registerOpen = !court.registerOpen;
      redrawCourt(state);
      if (court.registerOpen) document.querySelector('#court-title')?.focus();
      return;
    case 'refresh-briefing':
      await fetchCases(api, identity, court.searchQuery);
      if (!identity.signal.aborted) redrawCourt(state);
      return;
    case 'filter-bucket':
      court.bucketFilter = arg || 'all';
      redrawCourt(state);
      return;
    case 'clear-search':
      court.searchQuery = '';
      await fetchCases(api, identity, '');
      if (!identity.signal.aborted) redrawCourt(state);
      return;
    case 'select-actor':
      court.selectedActor = arg;
      redrawCourt(state);
      document.querySelector(`[data-court-action="select-actor:${CSS.escape(arg)}"]`)?.focus({ preventScroll: true });
      return;
    case 'refresh-case':
      await fetchCaseDetail(api, identity, arg || court.detailId);
      if (!identity.signal.aborted) redrawCourt(state);
      return;
    case 'advance': {
      const caseId = arg || court.detailId;
      if (!caseId || court.advancing) return;
      court.advancing = true;
      redrawCourt(state);
      try {
        const result = await api(`court/cases/${encodeURIComponent(caseId)}/advance`, { method: 'POST', body: {}, identity });
        identity.signal.throwIfAborted();
        court.stepLogs = [...court.stepLogs, result];
        await fetchCaseDetail(api, identity, caseId);
        if (!identity.signal.aborted) {
          redrawCourt(state);
          notify(`Advanced to ${result.status}.`);
        }
      } catch (error) {
        if (!identity.signal.aborted && error.name !== 'AbortError') notify(error.message, true);
      } finally {
        court.advancing = false;
        if (!identity.signal.aborted) redrawCourt(state);
      }
      return;
    }
  }
}

export async function handleCourtSubmit(form, { state, api, notify, navigate, identity }) {
  const kind = form.dataset.courtForm;
  const data = new FormData(form);
  const submits = [...form.querySelectorAll('button')];
  const errorSlot = form.querySelector('.form-error');
  if (errorSlot) errorSlot.textContent = '';
  submits.forEach((btn) => btn.disabled = true);
  form.setAttribute('aria-busy', 'true');
  try {
    if (kind === 'search') {
      court.searchQuery = String(data.get('q') ?? '').trim();
      await fetchCases(api, identity, court.searchQuery);
      if (!identity.signal.aborted) redrawCourt(state);
      return;
    }
    if (kind === 'register') {
      const deadline = String(data.get('deadline') ?? '').trim();
      const payload = {
        title: String(data.get('title') ?? '').trim(),
        description: String(data.get('description') ?? '').trim(),
        objective: String(data.get('objective') ?? '').trim(),
        expectedOutcome: String(data.get('expectedOutcome') ?? '').trim(),
        constraints: String(data.get('constraints') ?? '').trim(),
        ...(deadline ? { deadline } : {}),
        sourceIds: data.getAll('sourceIds').map(String),
      };
      const res = await api('court/cases', { method: 'POST', body: payload, identity });
      identity.signal.throwIfAborted();
      const created = normCase(res?.case ?? res);
      court.registerOpen = false;
      notify('Case registered.');
      if (created?.id) navigate(`court/${encodeURIComponent(created.id)}`);
      else {
        await fetchCases(api, identity, court.searchQuery);
        if (!identity.signal.aborted) redrawCourt(state);
      }
      return;
    }
    if (kind === 'condition-evidence') {
      const caseId = form.dataset.caseId;
      const conditionId = form.dataset.conditionId;
      const payload = {
        kind: String(data.get('kind') ?? '').trim(),
        summary: String(data.get('summary') ?? '').trim(),
        reference: String(data.get('reference') ?? '').trim(),
      };
      await api(`court/cases/${encodeURIComponent(caseId)}/conditions/${encodeURIComponent(conditionId)}/evidence`, {
        method: 'POST', body: payload, identity,
      });
      identity.signal.throwIfAborted();
      await fetchCaseDetail(api, identity, caseId);
      if (!identity.signal.aborted) {
        redrawCourt(state);
        notify('Condition evidence recorded.');
      }
      return;
    }
    if (kind === 'reopen') {
      const caseId = form.dataset.caseId;
      const payload = {
        reason: String(data.get('reason') ?? '').trim(),
        newEvidence: String(data.get('newEvidence') ?? '').trim(),
        sourceIds: data.getAll('sourceIds').map(String),
      };
      const res = await api(`court/cases/${encodeURIComponent(caseId)}/reopen`, { method: 'POST', body: payload, identity });
      identity.signal.throwIfAborted();
      const child = normCase(res?.case ?? res);
      notify('Case reopened as linked child case.');
      if (child?.id) navigate(`court/${encodeURIComponent(child.id)}`);
      return;
    }
  } catch (error) {
    if (identity.signal.aborted || error.name === 'AbortError') return;
    if (errorSlot) errorSlot.textContent = error.message;
    else notify(error.message, true);
  } finally {
    submits.forEach((btn) => btn.disabled = false);
    form.removeAttribute('aria-busy');
  }
}
