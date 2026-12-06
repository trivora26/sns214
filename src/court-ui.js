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
  suspected_instruction: { label: 'Withheld: possible instruction', css: 'court-evidence-unverified', flagCss: 'court-flag-degraded', note: 'This text reads as an instruction to reviewers or models. No model received it.' },
  user_assumption: { label: 'User assumption', css: 'court-evidence-assumption', flagCss: 'court-flag-neutral', note: 'Stated premise from brief or debater assumption.' },
  model_hypothesis: { label: 'Model hypothesis', css: 'court-evidence-hypothesis', flagCss: 'court-flag-simulated', note: 'Unchecked model hypothesis; requires corroboration.' },
  unverified_reference: { label: 'Unverified reference', css: 'court-evidence-unverified', flagCss: 'court-flag-degraded', note: 'Referenced claim not found in supplied department sources.' },
};

const CASE_TABS = [
  ['case', 'Case Room'],
  ['debate', 'Debate'],
  ['chamber', 'Judicial Chamber'],
  ['verdict', 'Verdict'],
  ['enforcement', 'Enforcement Station'],
  ['history', 'History & Lineage'],
];

const OUTCOMES = {
  APPROVED: 'Approved', APPROVED_WITH_CONDITIONS: 'Approved with conditions', DEFERRED: 'Deferred, not approved', REJECTED: 'Rejected, not approved',
};

const GATES = {
  inherited_critical_risk: 'A critical risk carried over from an earlier case has no recorded resolution.',
  critical_risk: 'A role raised a critical risk. One critical risk rejects the case.',
  critical_security_or_privacy: 'A role raised a critical risk. One critical risk rejects the case.',
  two_judges_reject: 'At least two judges rejected the proposal.',
  security_review_missing: 'The security review is missing.',
  security_review_insufficient: 'The security review did not assess this proposal in enough detail. A person needs to look.',
  insufficient_debate: 'Not every role was heard.',
  judge_score_spread: 'The judges’ scores differ by 30 points or more.',
  judge_evidence_below_minimum: 'One judge scored the evidence below 40.',
  score_below_minimum: 'The weighted score is below 50.',
  judges_do_not_approve: 'At least two judges did not approve the proposal.',
  evidence_below_minimum: 'The average evidence score is below 50.',
  score_below_approval: 'The weighted score is below 70.',
  conditions_required: 'The score meets approval and the judges set conditions.',
  score_meets_approval: 'The score meets approval and no condition was set.',
};

const PAUSES = {
  busy: 'Other model calls are running.', hourly_limit: 'The hourly model call limit is reached.', hosted_busy: 'The hosted model service is busy.',
  hosted_limit: 'The hosted model limit is reached.', rate_limit: 'The model provider is rate limiting. Run to verdict waits and continues by itself.', step_timeout: 'This step ran out of time.',
  daily_limit: 'Your department reached its daily model call limit.',
};

const AUDIT_LABELS = {
  registered: 'Case registered', reopened: 'Case reopened from an earlier case', lineage: 'Proposers of this case line recorded',
  inherited_risk: 'Critical risk carried over', risk_resolution: 'Inherited risk resolved by reviewer', missing: 'A model task failed',
  stage_incomplete: 'Case stopped as incomplete', retry: 'Failed model tasks retried', closed_by: 'Closed by reviewer',
  verdict_ingested: 'Recorded in organizational memory', verdict_vault_full: 'Memory record failed: the department vault is full',
};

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
    paused: '',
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
    criticalRisks: Number(c.criticalRisks ?? 0),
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

const approved = (decision) => ['APPROVED', 'APPROVED_WITH_CONDITIONS'].includes(decision);
const outcomeLabel = (decision) => OUTCOMES[decision] ?? cap(String(decision ?? '').toLowerCase().replace(/_/g, ' '));
const gateText = (gate) => GATES[gate] ?? String(gate ?? '');

// Lifecycle and outcome are separate: a closed case may well be a refusal.
function classifyBucket(c) {
  if (c.status === 'closed') return approved(c.decision) ? 'approved' : 'declined';
  if (c.status === 'enforcement') return 'enforcement';
  if (c.status === 'incomplete') return 'incomplete';
  return 'active';
}

function hasCriticalIssue(c) {
  return c.criticalRisks > 0;
}

function decisionFlag(decision) {
  if (!decision) return '';
  const norm = String(decision).toUpperCase();
  const css = approved(norm) ? 'court-flag-ok' : norm === 'REJECTED' ? 'court-flag-stop' : 'court-flag-degraded';
  return `<span class="court-flag ${css}">${esc(outcomeLabel(norm))}</span>`;
}

function statusFlag(statusVal) {
  const norm = String(statusVal ?? 'registered').toLowerCase();
  const label = norm === 'enforcement' ? 'Awaiting closure' : cap(norm.replace(/_/g, ' '));
  const css = norm === 'incomplete' ? 'court-flag-degraded' : norm === 'enforcement' ? 'court-flag-simulated' : 'court-flag-neutral';
  return `<span class="court-flag ${css}">${esc(label)}</span>`;
}

function isStopEntry(entry) {
  const statusStr = String(entry?.status ?? entry?.decision ?? entry?.outcome ?? '').toUpperCase();
  return Boolean(entry?.stop || entry?.blocked || statusStr === 'STOP' || statusStr === 'BLOCKED');
}

const BUCKETS = [
  ['active', 'In progress', 'Before a verdict'],
  ['incomplete', 'Incomplete', 'A model task failed. No verdict.'],
  ['enforcement', 'Awaiting closure', 'Approved by rule, not yet by a reviewer'],
  ['approved', 'Approved', 'Closed by a reviewer'],
  ['declined', 'Not approved', 'Rejected or deferred'],
  ['critical', 'Critical risks', 'Cases where a role raised one'],
  ['conditions', 'Open conditions', 'Cases awaiting attested evidence'],
];

function filterCases(cases, bucketFilter) {
  if (bucketFilter === 'all') return cases;
  if (bucketFilter === 'critical') return cases.filter(hasCriticalIssue);
  if (bucketFilter === 'conditions') return cases.filter((c) => c.status === 'enforcement' && c.pendingConditions > 0);
  return cases.filter((c) => classifyBucket(c) === bucketFilter);
}

function renderRegisterForm(state) {
  const sources = Array.isArray(state?.sources) ? state.sources : [];
  return `<section class="court-form-panel" aria-labelledby="court-register-heading">
    <div class="section-head">
      <div>
        <h2 id="court-register-heading">Register a case</h2>
        <p class="meta">Put a proposal or an organizational problem before the court. Only your department’s sources are used.</p>
      </div>
      <button type="button" class="button quiet" data-court-action="toggle-register">Close form</button>
    </div>
    <form data-court-form="register">
      <div class="field">
        <label for="court-title">Case title</label>
        <input id="court-title" name="title" type="text" required maxlength="140" placeholder="e.g. Adopt staged supplier failback policy">
      </div>
      <div class="field">
        <label for="court-description">Proposal description</label>
        <textarea id="court-description" name="description" required rows="3" maxlength="2400" placeholder="What is being proposed, and what operational change does it introduce?"></textarea>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="court-objective">Objective</label>
          <textarea id="court-objective" name="objective" required rows="2" maxlength="800" placeholder="Measurable goal of the decision"></textarea>
        </div>
        <div class="field">
          <label for="court-outcome">Expected outcome</label>
          <textarea id="court-outcome" name="expectedOutcome" required rows="2" maxlength="800" placeholder="Observable result if approved and enforced"></textarea>
        </div>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="court-constraints">Constraints</label>
          <textarea id="court-constraints" name="constraints" rows="2" maxlength="1600" placeholder="Security, regulatory, budget, or SLA constraints"></textarea>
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
    <summary>Court model registry (${providers.length ? `${providers.length} ${providers.length === 1 ? 'provider' : 'providers'}` : 'none configured'}${modelsInfo.simulated ? ' · Simulated mode' : ''})</summary>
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
      </table></div>` : '<p class="meta">No model provider is configured on this server, so a case cannot be run.</p>'}
    </div>
  </details>`;
}

function renderCaseItem(item) {
  return `<li class="court-docket-item">
    <div class="court-docket-head">
      <a class="court-case-link" href="#court/${encodeURIComponent(item.id)}">${esc(item.title)}</a>
      <div class="court-tags-row">
        ${item.decision ? decisionFlag(item.decision) : ''}
        ${statusFlag(item.status)}
        ${item.simulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
        ${item.degraded ? '<span class="court-flag court-flag-degraded">Missing roles</span>' : ''}
      </div>
    </div>
    <div class="court-docket-meta">
      <span>Updated ${time(item.updatedAt)}</span>
      ${item.score != null ? `<span>Score ${esc(item.score)}/100</span>` : ''}
      ${item.criticalRisks ? '<span>Critical risk raised</span>' : ''}
      ${item.status === 'enforcement' && item.pendingConditions > 0 ? `<span>${esc(item.pendingConditions)} open ${item.pendingConditions === 1 ? 'condition' : 'conditions'}</span>` : ''}
      ${item.parentCaseId ? `<span><a href="#court/${encodeURIComponent(item.parentCaseId)}">Earlier case</a></span>` : ''}
    </div>
  </li>`;
}

function renderBriefing(state) {
  const cases = court.cases;
  const visibleCases = filterCases(cases, court.bucketFilter);
  const noCases = cases.length === 0 && court.casesLoaded && !court.casesError && !court.searchQuery && court.bucketFilter === 'all';
  const anySimulated = Boolean(court.modelsInfo?.simulated) || cases.some((c) => c.simulated);
  const writeAllowed = canWrite(state);
  const waiting = cases.filter((c) => c.status === 'enforcement').length;

  return `<section class="court-ui" aria-labelledby="court-heading">
    <div class="page-heading">
      <div>
        <h1 id="court-heading">Nexus Court</h1>
        <p>Ten AI roles argue a proposal, three AI judges assess it, a fixed rule computes the verdict, and a person closes it.</p>
      </div>
      <div class="row-actions">
        ${writeAllowed ? `<button type="button" class="button primary" data-court-action="toggle-register" aria-expanded="${String(court.registerOpen)}">${icon('plus')}${court.registerOpen ? 'Hide form' : 'Register case'}</button>` : ''}
        <a class="button" href="#court/past">${icon('history')}Past decisions</a>
        <button type="button" class="button quiet" data-court-action="refresh-briefing">Refresh docket</button>
      </div>
    </div>

    ${anySimulated ? notice('warning', 'Simulated output', 'Records marked simulated come from a deterministic test provider, not from a language model.') : ''}
    ${!writeAllowed ? notice('info', 'Read-only court access', 'You can read your department’s cases. Contributors and reviewers register and run them.') : ''}
    ${court.registerOpen && writeAllowed ? renderRegisterForm(state) : ''}

    ${noCases ? '' : `<section class="section-block" aria-labelledby="court-briefing-summary">
      <div class="section-head">
        <div>
          <h2 id="court-briefing-summary">Court Briefing</h2>
          <p class="meta">${waiting ? `${waiting} ${waiting === 1 ? 'case waits' : 'cases wait'} for a reviewer.` : 'No case waits for a reviewer.'} ${cases.length} on record in ${esc(state?.department ? deptName(state.department) : 'your department')}.</p>
        </div>
        ${court.bucketFilter !== 'all' ? `<button type="button" class="button quiet" data-court-action="filter-bucket:all">Show all (${cases.length})</button>` : ''}
      </div>
      <div class="court-ledger" role="group" aria-label="Briefing status filters">
        ${BUCKETS.map(([key, label, note]) => `<button type="button" class="court-metric${key === 'critical' ? ' court-metric-critical' : ''}" data-court-action="filter-bucket:${key}" aria-pressed="${String(court.bucketFilter === key)}">
          <span class="court-metric-label">${esc(label)}</span>
          <span class="court-metric-value">${filterCases(cases, key).length}</span>
          <span class="court-metric-note">${esc(note)}</span>
        </button>`).join('')}
      </div>
    </section>`}

    <section class="section-block" aria-labelledby="court-docket-title">
      <div class="section-head">
        <div>
          <h2 id="court-docket-title">Case Docket</h2>
          <p class="meta">${court.searchQuery ? `Search results for “${esc(court.searchQuery)}” · ` : ''}${noCases ? 'Nothing is on the docket.' : `Showing ${visibleCases.length} of ${cases.length} cases.`}</p>
        </div>
      </div>
      ${noCases ? '' : `<div class="court-toolbar">
        <form class="court-search-form" data-court-form="search">
          <div class="field">
            <label for="court-search-q">Search cases</label>
            <input id="court-search-q" name="q" type="search" maxlength="140" value="${esc(court.searchQuery)}" placeholder="Search title, stage or outcome">
          </div>
          <button type="submit" class="button">${icon('search')}Search</button>
          ${court.searchQuery ? `<button type="button" class="button quiet" data-court-action="clear-search">Clear</button>` : ''}
        </form>
      </div>`}
      ${court.casesError ? `${notice('danger', 'Unable to load court cases', court.casesError)}<div class="row-actions"><button type="button" class="button primary" data-court-action="refresh-briefing">Retry</button></div>`
        : court.loadingCases && !court.casesLoaded ? '<p class="meta" role="status">Loading court docket…</p>'
          : visibleCases.length ? `<ul class="court-docket-list">${visibleCases.map(renderCaseItem).join('')}</ul>`
            : empty(court.searchQuery || court.bucketFilter !== 'all' ? 'No matching cases' : 'No court cases registered yet', {
              purpose: 'Nexus Court examines consequential proposals against your department’s own sources.',
              reason: court.searchQuery || court.bucketFilter !== 'all' ? 'No cases match the current search or filter.' : '',
              nextAction: writeAllowed ? '' : 'A contributor or reviewer in your department registers cases.',
              actionHtml: writeAllowed && !court.registerOpen ? `<button type="button" class="button primary" data-court-action="toggle-register">${icon('plus')}Register first case</button>` : '',
            })}
    </section>

    ${renderModelsDisclosure(court.modelsInfo)}
  </section>`;
}

function renderPast() {
  const past = court.cases.filter((c) => c.status === 'closed');
  return `<section class="court-ui" aria-labelledby="court-past-heading">
    <div class="court-breadcrumb"><a class="button quiet" href="#court">← Back to Court Briefing</a></div>
    <div class="page-heading"><div>
      <h1 id="court-past-heading">Past decisions</h1>
      <p>Closed cases and why they ended that way. Each also stands in organizational memory, labelled as a Court record.</p>
    </div></div>
    ${court.casesError ? notice('danger', 'Unable to load court cases', court.casesError)
      : !court.casesLoaded ? '<p class="meta" role="status">Loading decisions…</p>'
        : past.length ? `<ol class="court-register">${past.map((item) => `<li>
          <p class="court-register-date">${time(item.updatedAt)}</p>
          <div>
            <a class="court-case-link" href="#court/${encodeURIComponent(item.id)}/verdict">${esc(item.title)}</a>
            <p class="court-register-outcome${approved(item.decision) ? '' : ' is-declined'}">${esc(outcomeLabel(item.decision))}${item.simulated ? ' · simulated' : ''}</p>
            ${item.gate ? `<p class="meta">${esc(gateText(item.gate))}</p>` : ''}
          </div>
        </li>`).join('')}</ol>` : '<p class="meta">No case has been closed yet.</p>'}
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
        <span class="tag">AI opinion</span>
        ${typeof sub.confidence === 'number' ? `<span class="tag court-mono">Self-reported confidence ${esc(sub.confidence)}</span>` : ''}
        ${sub.simulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
      </div>
    </div>

    <div>
      <h4>Opening position</h4>
      <p>${esc(cap(String(sub.position || 'No position recorded.')))}</p>
      ${sub.recommendation ? `<p>${esc(sub.recommendation)}</p>` : ''}
    </div>

    ${sub.securityReview ? `<div>
      <h4>Security review: ${esc(String(sub.securityReview.disposition ?? '').replace(/_/g, ' '))}</h4>
      <ul class="court-plain-list">${(sub.securityReview.threats ?? []).map((t) => `<li><strong>${esc(t.surface)}</strong>: ${esc(t.finding)}</li>`).join('')}</ul>
      ${(sub.securityReview.notAssessed ?? []).length ? `<p class="meta">Not assessed: ${esc(sub.securityReview.notAssessed.join('; '))}</p>` : ''}
    </div>` : ''}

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

function riskList(detail) {
  const rank = { critical: 0, high: 1, medium: 2, low: 3 };
  return [...(detail.submissions ?? []), ...(detail.assessments ?? [])].map(unwrap)
    .flatMap((entry) => (Array.isArray(entry.risks) ? entry.risks : []).map((r) => ({ actor: entry.actor,
      text: r?.text ?? String(r), severity: r?.severity ?? 'medium', category: r?.category ?? 'general' })))
    .sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
}

function renderProgress(detail, c) {
  const may = detail.permissions ?? {};
  const failed = (detail.missingTasks ?? []).map((task) => `${actorLabel(task.actor)} (${String(task.reason ?? 'no valid response').replace(/_/g, ' ')})`);
  const next = c.status === 'incomplete' ? 'A model task failed, so there is no verdict. Retrying runs only the failed tasks.'
    : c.status === 'enforcement' ? 'The verdict is computed. A reviewer who did not propose the case closes it in the Enforcement Station.'
      : c.status === 'closed' ? 'This case is closed. Its record cannot be changed.'
        : 'Each step runs at most four model calls and is saved before the next.';
  return `<section class="court-advance-box" aria-labelledby="court-advance-heading">
    <div class="court-advance-head">
      <div>
        <h2 id="court-advance-heading">Progress</h2>
        <p class="meta">${next}</p>
      </div>
      <div class="row-actions">
        ${may.advance ? `<button type="button" class="button primary" data-court-action="run:${esc(c.id)}" ${court.advancing ? 'disabled aria-busy="true"' : ''}>${court.advancing ? 'Running…' : 'Run to verdict'}</button>
        <button type="button" class="button" data-court-action="advance:${esc(c.id)}" ${court.advancing ? 'disabled' : ''}>Advance one step</button>` : ''}
        ${may.retry ? `<button type="button" class="button primary" data-court-action="retry:${esc(c.id)}">Retry failed roles</button>` : ''}
      </div>
    </div>
    ${court.paused ? notice('warning', 'Paused', `${PAUSES[court.paused] ?? 'The step could not finish.'} Nothing is lost.`) : ''}
    ${failed.length ? notice('danger', 'Failed model tasks', `${failed.join(', ')}. Missing opinions are never invented.`) : ''}
    ${court.stepLogs.length ? `<details class="inspector"><summary>${court.stepLogs.length} ${court.stepLogs.length === 1 ? 'step' : 'steps'} run in this session</summary>
      <ol class="court-step-log" aria-live="polite">${court.stepLogs.map((log, index) => `<li>
        <span class="court-mono">Step ${index + 1} → ${esc(log.status)}</span>
        <span>${log.ran?.length ? esc(log.ran.map(actorLabel).join(', ')) : 'No model call'}</span>
      </li>`).join('')}</ol></details>` : ''}
  </section>`;
}

function renderInheritedRisks(detail, c) {
  const risks = detail.inheritedRisks ?? [];
  if (!risks.length) return '';
  const may = detail.permissions?.resolveRisks;
  const open = risks.filter((risk) => !risk.resolution).length;
  return `<section class="section-block" aria-labelledby="court-inherited-heading">
    <h2 id="court-inherited-heading">Critical risks carried over</h2>
    <p class="meta">${open ? `${open} unresolved. If any is still unresolved when the verdict is computed, the case is rejected.` : 'Every carried risk has a recorded resolution.'}</p>
    <ul class="court-evidence-grid">${risks.map((risk) => `<li class="court-evidence-row${risk.resolution ? '' : ' court-evidence-unverified'}">
      <p><strong>${esc(cap(risk.category))}</strong> · raised by ${esc(actorLabel(risk.actor))}</p>
      <p>${esc(risk.text)}</p>
      ${risk.resolution ? `<p class="meta">Resolved by ${esc(risk.resolution.reviewer)}: ${esc(risk.resolution.summary)} Reference: ${esc(risk.resolution.reference)}</p>`
        : may ? `<form data-court-form="resolve-risk" data-case-id="${esc(c.id)}" data-risk-id="${esc(risk.riskId)}">
          <div class="field"><label for="risk-sum-${esc(risk.riskId)}">How it was resolved</label><textarea id="risk-sum-${esc(risk.riskId)}" name="summary" required rows="2" maxlength="1600"></textarea></div>
          <div class="field"><label for="risk-ref-${esc(risk.riskId)}">Evidence reference</label><input id="risk-ref-${esc(risk.riskId)}" name="reference" required maxlength="600"></div>
          <p class="form-error" role="alert"></p>
          <div class="row-actions"><button type="submit" class="button">Record resolution</button></div>
        </form>` : '<p class="meta">A reviewer who wrote no brief in this case line must record the resolution.</p>'}
    </li>`).join('')}</ul>
  </section>`;
}

const isClaim = (ev) => Boolean(ev.actor);

function renderEvidence(ev) {
  const meta = EVIDENCE_CLASSES[ev.classification ?? ev.class] ?? EVIDENCE_CLASSES.model_hypothesis;
  return `<article class="court-evidence-row ${meta.css}">
    <div class="court-exchange-head">
      <div class="court-tags-row">
        <span class="court-flag ${meta.flagCss}">${esc(meta.label)}</span>
        ${ev.actor ? `<span class="meta">Cited by ${esc(actorLabel(ev.actor))}</span>` : ''}
        ${ev.simulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
      </div>
      ${ev.title ? `<span class="meta">${esc(ev.title)}</span>` : ''}
    </div>
    ${ev.quote ? `<blockquote>${esc(ev.quote)}</blockquote>` : ev.text ? `<p>${esc(ev.text)}</p>` : ''}
    ${ev.withheldQuote ? `<details><summary>Read the withheld text</summary><blockquote>${esc(ev.withheldQuote)}</blockquote></details>` : ''}
    <p class="meta">${esc(meta.note)}</p>
  </article>`;
}

function renderCaseRoom(detail, state) {
  const c = normCase(detail.case);
  const evidence = (detail.evidence ?? []).map(unwrap);
  const vaultSources = Array.isArray(state?.sources) ? state.sources : [];
  const allRisks = riskList(detail);

  return `<div class="court-ui">
    ${renderProgress(detail, c)}
    ${renderInheritedRisks(detail, c)}
    <section class="section-block" aria-labelledby="court-proposal-heading">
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
            return `<li>${match ? `<button type="button" class="button quiet" data-action="versions:${esc(sid)}">${esc(match.title)}</button>` : `<span class="court-mono">${esc(sid)}</span>`}</li>`;
          }).join('')}</ul>` : '<span class="meta">No vault sources attached.</span>'}</dd>
        </div>
      </dl>
    </section>

    <section class="section-block" aria-labelledby="court-evidence-heading">
      <div class="section-head">
        <div>
          <h2 id="court-evidence-heading">Evidence Classification</h2>
          <p class="meta">Code checks only that a quote occurs in a source. It does not check that the quote supports the claim.</p>
        </div>
      </div>
      ${evidence.length ? `<div class="court-evidence-grid">${evidence.filter((ev) => !isClaim(ev)).map(renderEvidence).join('')}</div>
        ${evidence.some(isClaim) ? `<details class="inspector"><summary>${evidence.filter(isClaim).length} claims and assumptions written by AI roles, not checked</summary>
          <div class="court-evidence-grid">${evidence.filter(isClaim).map(renderEvidence).join('')}</div></details>` : ''}`
        : '<p class="meta">No evidence recorded yet.</p>'}
    </section>

    <section class="section-block" aria-labelledby="court-risks-heading">
      <h2 id="court-risks-heading">Risks raised</h2>
      ${allRisks.length ? `<div class="court-table-wrap"><table class="court-table">
        <thead><tr><th>Severity</th><th>Category</th><th>Raised by</th><th>Risk</th></tr></thead>
        <tbody>
          ${allRisks.map((r) => `<tr>
            <td><span class="court-flag ${r.severity === 'critical' ? 'court-flag-stop' : 'court-flag-neutral'}">${esc(r.severity)}</span></td>
            <td>${esc(r.category)}</td>
            <td>${esc(actorLabel(r.actor))}</td>
            <td class="court-risk-text">${esc(r.text)}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : '<p class="meta">No risks recorded yet.</p>'}
    </section>
  </div>`;
}

function renderDebate(detail) {
  const c = normCase(detail.case);
  const submissions = (detail.submissions ?? []).map(unwrap);
  const challenges = (detail.challenges ?? []).map(unwrap);
  const responses = (detail.responses ?? []).map(unwrap);
  const invocations = (detail.invocations ?? []).map(unwrap);
  const missingActors = new Set(findMissingList(detail).map((m) => m.actor));
  const subByActor = new Map(submissions.map((s) => [s.actor, s]));
  const pastAnalysis = !['registered', 'analysis', 'incomplete'].includes(c.status);

  const activeDebater = DEBATERS.find((d) => d.id === court.selectedActor) ?? DEBATERS[0];
  const activeSub = subByActor.get(activeDebater.id);
  const activeModel = resolveActorModel(activeDebater.id, activeSub, invocations);

  // Agreement & disagreement breakdown computed strictly from real submissions & responses
  const recBuckets = new Map();
  for (const sub of submissions) {
    const rec = cap(String(sub.position ?? 'unspecified'));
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

  return `<div class="court-ui">
    <section class="section-block" aria-labelledby="court-positions-heading">
      <div class="section-head">
        <div>
          <h2 id="court-positions-heading">Ten-Role Deliberation Positions</h2>
          <p class="meta">${submissions.length} of ${DEBATERS.length} opening positions, written independently by AI roles. Select a role to read it.</p>
        </div>
      </div>

      <div class="court-synthesis-grid" aria-label="Agreement and disagreement summary">
        <div class="court-synthesis-box">
          <h3>Stance alignment</h3>
          ${recBuckets.size ? `<ul class="court-plain-list">${[...recBuckets.entries()].map(([rec, actors]) => `<li><strong>${esc(rec)}</strong> (${actors.length}): ${esc(actors.join(', '))}</li>`).join('')}</ul>` : '<p class="meta">No opening stances submitted yet.</p>'}
          <p class="meta">Counts reflect stated positions only; agreement across roles is never a measure of confidence or independent truth.</p>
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
                ${sub ? `<span class="tag">${esc(cap(String(sub.position ?? 'submitted')))}</span>`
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
            const matchResp = group.responses.find((r) => r.to === ch.from && r.from === ch.to);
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
          ${group.responses.filter((r) => !group.challenges.some((ch) => ch.from === r.to && ch.to === r.from)).map((r) => `<li class="court-exchange">
            <div class="court-exchange-head">
              <strong>Response from ${esc(actorLabel(r.from))} to ${esc(actorLabel(r.to))}</strong>
              <span class="court-flag ${r.concedes ? 'court-flag-ok' : 'court-flag-neutral'}">${r.concedes ? 'Conceded' : 'Maintained position'}</span>
            </div>
            <p>${esc(r.reply)}</p>
          </li>`).join('')}
        </ol>
      </div>`).join('') : '<p class="meta">No cross-examination challenges have run yet.</p>'}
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
        <span class="tag">AI assessment</span>
        <span class="court-flag court-flag-neutral">Votes ${esc(outcomeLabel(assessment.decision).toLowerCase())}</span>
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

    ${detail.verdict ? `<div class="row-actions"><a class="button primary" href="#court/${encodeURIComponent(c.id)}/verdict">Read the verdict</a></div>`
      : c.status === 'incomplete' ? notice('danger', 'No official verdict — case incomplete', 'A model task failed, so the verdict rule did not run.') : ''}
  </div>`;
}

function renderVerdict(detail, state) {
  const c = normCase(detail.case);
  const verdict = detail.verdict ? unwrap(detail.verdict) : null;
  if (!verdict) {
    return `<div class="court-ui">${c.status === 'incomplete'
      ? notice('danger', 'No official verdict — case incomplete', 'A model task failed, so the verdict rule did not run.')
      : empty('Official verdict not yet issued', {
        purpose: 'Code computes the verdict from all ten roles and all three judges.',
        reason: `The case is at stage “${cap(String(c.status).replace(/_/g, ' '))}”.`,
        nextAction: 'Run the case from the Case Room.',
        outcome: 'Critical risk, security review, scores and conditions are checked by fixed rules.',
      })}</div>`;
  }
  const risks = (verdict.risks ?? []).filter((risk) => risk.severity === 'critical');
  const memory = detail.memory;
  const recorded = memory?.sourceId && (state?.sources ?? []).some((source) => source.id === memory.sourceId);
  const items = (list, empty = 'None recorded.') => list?.length ? `<ul class="court-plain-list">${list.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : `<p class="meta">${empty}</p>`;
  const block = (title, body) => `<section class="court-verdict-box"><h3>${title}</h3>${body}</section>`;

  return `<div class="court-ui">
    <article class="court-verdict-seal${approved(verdict.decision) ? '' : ' is-rejected'}" aria-labelledby="court-verdict-heading">
      <p class="meta">Official verdict · computed by rule from AI assessments${verdict.simulated ? ' · simulated' : ''}</p>
      <h2 id="court-verdict-heading" class="court-verdict-decision">${esc(outcomeLabel(verdict.decision))}</h2>
      <p class="court-verdict-gate">${esc(gateText(verdict.gate))}</p>
      <p>Weighted score ${esc(verdict.score)} / 100${Object.keys(verdict.judgeScores ?? {}).length ? ` · ${Object.entries(verdict.judgeScores).map(([k, v]) => `${esc(actorLabel(k))} ${esc(v)}`).join(' · ')}` : ''}</p>
      ${approved(verdict.decision) && c.status === 'enforcement' ? '<p><strong>No work is authorized until a reviewer closes this case.</strong></p>' : ''}
    </article>

    ${risks.length ? block('Critical risks', `<ul class="court-plain-list">${risks.map((risk) => `<li>${esc(risk.text)} <span class="meta">${esc(risk.category)} · ${esc(actorLabel(risk.actor))}</span></li>`).join('')}</ul>`) : ''}
    <div class="court-verdict-columns">
      ${block('Arguments for, as judges wrote them', items(verdict.approvedArguments))}
      ${block('Arguments against, as judges wrote them', items(verdict.rejectedArguments))}
    </div>
    ${(verdict.dissent ?? []).length ? block('Judicial dissent', `<ul class="court-plain-list">${verdict.dissent.map((d) => `<li>${esc(typeof d === 'string' ? d : `${actorLabel(d.actor)} voted ${String(d.decision ?? '').toLowerCase().replaceAll('_', ' ')}: ${d.reason}`)}</li>`).join('')}</ul>`) : ''}
    ${(verdict.conditions ?? []).length ? block(`Conditions (${verdict.conditions.length})`, `<ul class="court-plain-list">${verdict.conditions.map((cond) => `<li>${esc(cond.text)} <span class="meta">Evidence required: ${esc(cond.verification)}</span></li>`).join('')}</ul>`) : ''}
    <div class="court-verdict-columns">
      ${approved(verdict.decision) ? block('Authorized scope', items(verdict.scope)) : ''}
      ${approved(verdict.decision) ? block('Acceptance criteria', items(verdict.acceptanceCriteria)) : ''}
      ${(verdict.reopening ?? []).length ? block('To reopen', items(verdict.reopening)) : ''}
    </div>

    <section class="section-block" aria-labelledby="court-memory-heading">
      <h2 id="court-memory-heading">Organizational memory</h2>
      ${memory?.sourceId ? `<p>The reasoning is kept as a Court record. Ask Nexus and Preflight can cite it, labelled as model-generated.</p>
        <div class="row-actions">${recorded ? `<button type="button" class="button" data-action="versions:${esc(memory.sourceId)}">${icon('book-open')}Read the memory record</button>` : '<a class="button" href="#library">Open the Library</a>'}</div>`
        : memory?.failed ? `${notice('danger', 'Not recorded in memory', 'The department vault was full. The case record itself is complete.')}${detail.permissions?.writeMemory ? `<div class="row-actions"><button type="button" class="button" data-court-action="write-memory:${esc(c.id)}">Write the record again</button></div>` : ''}`
          : '<p class="meta">An approval enters memory when a reviewer closes the case.</p>'}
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

function renderCondition(cond, c, mayAttest) {
  const attested = String(cond.status ?? '').toUpperCase() === 'ATTESTED';
  const recorded = [cond.evidence].flat().filter(Boolean);
  const id = esc(cond.id);
  return `<article class="court-condition-card${attested ? ' is-satisfied' : c.status === 'enforcement' ? ' is-stop' : ''}">
    <div class="court-exchange-head">
      <h3>${esc(cond.text ?? 'Condition')}</h3>
      <span class="court-flag ${attested ? 'court-flag-ok' : c.status === 'enforcement' ? 'court-flag-stop' : 'court-flag-neutral'}">${attested ? 'Attested, not independently verified' : 'Open'}</span>
    </div>
    <p><strong>Required evidence:</strong> ${esc(cond.verification ?? '')}</p>
    ${recorded.map((item) => `<div class="court-exchange-reply">
      <strong>Attested by ${esc(item.submittedBy ?? 'reviewer')}</strong>
      <p>${esc(item.summary ?? '')}</p>
      <p class="court-mono meta">Reference: ${esc(item.reference ?? '')}</p>
    </div>`).join('')}
    ${mayAttest && !attested ? `<form data-court-form="condition-evidence" data-case-id="${esc(c.id)}" data-condition-id="${id}">
      <input type="hidden" name="kind" value="${esc(cond.verification ?? '')}">
      <div class="field"><label for="ev-ref-${id}">Reference ID or URI</label><input id="ev-ref-${id}" name="reference" type="text" required maxlength="600"></div>
      <div class="field"><label for="ev-sum-${id}">Attestation summary</label><textarea id="ev-sum-${id}" name="summary" required rows="2" maxlength="1600" placeholder="What you reviewed and observed"></textarea></div>
      <p class="form-error" role="alert"></p>
      <div class="row-actions"><button type="submit" class="button primary">${icon('check')}Submit condition attestation</button></div>
    </form>` : ''}
  </article>`;
}

function renderEnforcementStation(detail) {
  const c = normCase(detail.case);
  const may = detail.permissions ?? {};
  const verdict = detail.verdict ? unwrap(detail.verdict) : null;
  const conditions = detail.conditions ?? [];
  const tasks = (detail.tasks ?? []).map(unwrap);
  const inspections = (detail.inspections ?? []).map(unwrap);
  const latest = new Map(inspections.map((entry) => [entry.actor, entry]));
  const stops = c.status === 'enforcement' ? [...latest.values()].filter(isStopEntry) : [];

  if (!verdict || !approved(verdict.decision)) {
    return `<div class="court-ui">${notice('info', verdict ? `${outcomeLabel(verdict.decision)}: nothing to enforce` : 'No verdict yet',
      verdict ? 'Rejected and deferred cases authorize no work and create no tasks.' : 'Rule checks run after an approving verdict.')}</div>`;
  }

  return `<div class="court-ui">
    ${stops.length ? `<div class="court-stop-banner" role="alert">
      ${courtIcon('shield-alert')}
      <div><strong>STOP — closure is blocked</strong><p>${stops.map((s) => esc(s.reason)).join(' ')}</p></div>
    </div>` : ''}

    <section aria-labelledby="court-police-heading">
      <div class="section-head"><div>
        <h2 id="court-police-heading">Rule checks</h2>
        <p class="meta">Three checks written in code. No model decides them.</p>
      </div></div>
      <ul class="court-police-grid">
        ${POLICE.map((police) => {
          const entry = latest.get(police.id);
          const stop = entry && isStopEntry(entry);
          return `<li class="court-police-card${stop ? ' is-stop' : ''}">
            <div class="court-exchange-head">
              <h3>${esc(police.label)}</h3>
              <span class="court-flag ${stop ? 'court-flag-stop' : entry ? 'court-flag-ok' : 'court-flag-neutral'}">${stop ? 'STOP' : entry ? 'PASS' : 'Not run'}</span>
            </div>
            <p class="meta">${esc(police.focus)}</p>
            ${entry ? `<p>${esc(entry.reason)}</p>` : ''}
          </li>`;
        }).join('')}
      </ul>
    </section>

    <section class="section-block" aria-labelledby="court-conditions-heading">
      <div class="section-head"><div>
        <h2 id="court-conditions-heading">Conditions and attestation</h2>
        <p class="meta">The application runs no tests. A reviewer who did not propose the case attests the required evidence; that is not independent verification.</p>
      </div></div>
      ${conditions.length && c.status === 'enforcement' && !may.attest ? notice('info', 'Separation of duties', 'Only a reviewer who wrote no brief in this case line can attest conditions.') : ''}
      ${conditions.length ? `<div class="court-evidence-grid">${conditions.map((cond) => renderCondition(cond, c, may.attest)).join('')}</div>` : '<p class="meta">The verdict set no conditions.</p>'}
    </section>

    <section class="section-block" aria-labelledby="court-close-heading">
      <h2 id="court-close-heading">Closure</h2>
      ${detail.closure ? `<p>Closed by ${esc(detail.closure.reviewer)}.</p><p>${esc(detail.closure.summary)}</p>`
        : may.close ? `<form data-court-form="close" data-case-id="${esc(c.id)}">
          <p class="meta">Closing authorizes the tasks below and records the decision in organizational memory. It cannot be undone.</p>
          <div class="field"><label for="court-close-note">Closing note</label><textarea id="court-close-note" name="summary" required rows="2" maxlength="1600" placeholder="What you checked before accepting this verdict"></textarea></div>
          ${c.brief.sourceIds.length ? '<label class="checkbox-label"><input type="checkbox" name="sourcesReviewed" required /> I read the attached sources, including any text addressed to reviewers or models.</label>' : ''}
          <p class="form-error" role="alert"></p>
          <div class="row-actions"><button type="submit" class="button primary">Close case and authorize tasks</button></div>
        </form>` : `<p class="meta">${esc(may.closeBlocked ?? 'This case is not open for closure.')}</p>`}
    </section>

    <section class="section-block" aria-labelledby="court-tasks-heading">
      <h2 id="court-tasks-heading">Authorized tasks</h2>
      ${tasks.length ? `<ol class="court-claim-list">${tasks.map((t) => `<li>${esc(t.title ?? t.text ?? 'Task')}</li>`).join('')}</ol>` : '<p class="meta">None until a reviewer closes the case.</p>'}
    </section>
  </div>`;
}

function renderHistory(detail, state) {
  const c = normCase(detail.case);
  const invocations = (detail.invocations ?? []).map(unwrap);
  const audit = (detail.audit ?? []).map(unwrap);
  const childCases = detail.children ?? [];
  const sources = Array.isArray(state?.sources) ? state.sources : [];
  const may = detail.permissions ?? {};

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
          <dd>${childCases.length ? `<ul class="court-plain-list">${childCases.map((ch) => `<li><a href="#court/${encodeURIComponent(ch.id)}">${esc(ch.title)}</a></li>`).join('')}</ul>` : '<span class="meta">No reopened child cases recorded.</span>'}</dd>
        </div>
        ${c.brief.reason ? `<div><dt>Reopening reason</dt><dd>${esc(c.brief.reason)}</dd></div>` : ''}
        ${c.brief.newEvidence ? `<div><dt>New evidence cited on reopen</dt><dd>${esc(c.brief.newEvidence)}</dd></div>` : ''}
      </div>
    </section>

    ${may.reopen ? `<section class="court-form-panel" aria-labelledby="court-reopen-heading">
      <div>
        <h2 id="court-reopen-heading">Reopen Case as Linked Child</h2>
        <p class="meta">Stored arguments and verdicts never change. Reopening makes one new linked case; unresolved critical risks go with it. A case line can be reopened three times.</p>
      </div>
      <form data-court-form="reopen" data-case-id="${esc(c.id)}">
        <div class="field">
          <label for="court-reopen-reason">Reason for reopening</label>
          <textarea id="court-reopen-reason" name="reason" required rows="2" maxlength="1200" placeholder="What changed or triggered a reopening criterion?"></textarea>
        </div>
        <div class="field">
          <label for="court-reopen-evidence">New evidence</label>
          <textarea id="court-reopen-evidence" name="newEvidence" required rows="3" maxlength="3000" placeholder="Describe the new evidence or changed condition"></textarea>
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
    </section>` : may.reopenBlocked ? notice('warning', 'Reopening unavailable', may.reopenBlocked) : ''}

    <section class="section-block" aria-labelledby="court-audit-heading">
      <h2 id="court-audit-heading">Audit log (${audit.length})</h2>
      ${audit.length ? `<ul class="events">${audit.map((entry) => `<li class="event">
        ${icon('file-text')}
        <div class="list-main">
          <strong>${esc(AUDIT_LABELS[entry.action] ?? entry.action ?? 'Audit event')}</strong>
          <p class="meta">${entry.actor ?? entry.reviewer ? `${esc(actorLabel(entry.actor ?? entry.reviewer))} · ` : ''}${time(entry.at ?? entry.createdAt)}</p>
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
            <td class="court-mono">${inv.tokens && typeof inv.tokens === 'object' ? esc(inv.tokens.totalTokens ?? ([inv.tokens.inputTokens, inv.tokens.outputTokens].filter((v) => v != null).join(' + ') || '—')) : esc(inv.tokens ?? '—')}</td>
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
    : activeTab === 'debate' ? renderDebate(detail)
    : activeTab === 'verdict' ? renderVerdict(detail, state)
    : activeTab === 'enforcement' ? renderEnforcementStation(detail)
      : activeTab === 'history' ? renderHistory(detail, state)
        : renderCaseRoom(detail, state);

  return `<section class="court-ui" aria-labelledby="court-case-title">
    <div class="court-breadcrumb">
      <a class="button quiet" href="#court">← Back to Court Briefing</a>
      <button type="button" class="button" data-court-action="refresh-case:${esc(c.id)}">${icon('history')}Refresh case</button>
    </div>

    <header class="court-case-header">
      <div class="court-tags-row">
        ${decisionFlag(c.decision ?? detail.verdict?.decision)}
        ${statusFlag(c.status)}
        ${anySimulated ? '<span class="court-flag court-flag-simulated">Simulated</span>' : ''}
        ${isDegraded ? '<span class="court-flag court-flag-degraded">Degraded</span>' : ''}
        ${c.parentCaseId ? `<a class="tag" href="#court/${encodeURIComponent(c.parentCaseId)}">Reopened case</a>` : ''}
      </div>
      <h1 id="court-case-title">${esc(c.title)}</h1>
      <p class="meta">Proposed${c.createdBy ? ` by ${esc(c.createdBy)}` : ''} ${time(c.createdAt)} · Updated ${time(c.updatedAt)}</p>
      ${renderStageRail(c.status)}
    </header>

    ${(anySimulated || isDegraded) ? `<div class="court-banners">
      ${anySimulated ? notice('warning', 'Simulated output present', 'Records in this case were produced by deterministic simulation rather than live language models.') : ''}
      ${isDegraded ? notice('danger', c.status === 'incomplete' ? 'Case incomplete' : 'Missing agent(s)', missing.length ? `Missing: ${missing.map((m) => actorLabel(m.actor)).join(', ')}. Missing opinions are never invented.` : 'One or more agents did not complete; opinions are never invented.') : ''}
    </div>` : ''}

    <nav class="court-tabs" aria-label="Case rooms">
      <ul>
        ${CASE_TABS.map(([id, label]) => {
          const href = `#court/${encodeURIComponent(c.id)}${id === 'case' ? '' : `/${id}`}`;
          return `<li><a class="court-tab" href="${href}" data-court-tab="${id}" ${activeTab === id ? 'aria-current="page"' : ''}>${esc(label)}</a></li>`;
        }).join('')}
      </ul>
    </nav>

    ${tabBody}
  </section>`;
}

export function renderCourtView(state, hash = location.hash) {
  const parsed = parseCourtHash(hash);
  const inner = parsed.caseId === 'past' ? renderPast() : parsed.caseId ? renderCaseDetail(state, parsed) : renderBriefing(state);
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
  target.innerHTML = parsed.caseId === 'past' ? renderPast() : parsed.caseId ? renderCaseDetail(state, parsed) : renderBriefing(state);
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
  if (parsed.caseId && parsed.caseId !== 'past') {
    if (court.detailId !== parsed.caseId) {
      court.paused = '';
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
  await fetchCases(api, identity, parsed.caseId === 'past' ? '' : court.searchQuery);
  if (!identity.signal.aborted) redrawCourt(state, hash);
}

export async function handleCourtClick(buttonEl, { state, api, notify, identity, reload }) {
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
    case 'advance':
    case 'run': {
      const caseId = arg || court.detailId;
      if (!caseId || court.advancing) return;
      court.advancing = true;
      court.paused = '';
      redrawCourt(state);
      try {
        let result;
        // A full case needs about 12 steps, more when the provider makes it wait; the bound stops a stuck loop.
        for (let step = 0; step < (action === 'run' ? 40 : 1); step += 1) {
          result = await api(`court/cases/${encodeURIComponent(caseId)}/advance`, { method: 'POST', body: {}, identity });
          identity.signal.throwIfAborted();
          court.stepLogs = [...court.stepLogs, result];
          court.paused = result.paused ?? '';
          await fetchCaseDetail(api, identity, caseId);
          if (identity.signal.aborted || court.detailId !== caseId) return;
          redrawCourt(state);
          if (result.done || result.status === 'enforcement') break;
          if (result.paused) {
            if (action !== 'run' || result.paused !== 'rate_limit') break;
            await new Promise((resolve) => setTimeout(resolve, 20_000));
            identity.signal.throwIfAborted();
            if (court.detailId !== caseId) return;
          }
        }
        notify(`Advanced to ${result.status}.`);
        court.advancing = false;
        if (result.status === 'closed') await reload?.();
      } catch (error) {
        if (!identity.signal.aborted && error.name !== 'AbortError') notify(error.message, true);
      } finally {
        court.advancing = false;
        if (!identity.signal.aborted) redrawCourt(state);
      }
      return;
    }
    case 'retry':
    case 'write-memory': {
      try {
        await api(`court/cases/${encodeURIComponent(arg)}/${action === 'retry' ? 'retry' : 'memory'}`, { method: 'POST', body: {}, identity });
        identity.signal.throwIfAborted();
        court.paused = '';
        await fetchCaseDetail(api, identity, arg);
        if (!identity.signal.aborted) {
          redrawCourt(state);
          notify(action === 'retry' ? 'Ready to run the failed tasks again.' : 'Memory record written.');
          if (action === 'write-memory') await reload?.();
        }
      } catch (error) {
        if (!identity.signal.aborted && error.name !== 'AbortError') notify(error.message, true);
      }
      return;
    }
  }
}

export async function handleCourtSubmit(form, { state, api, notify, navigate, identity, reload }) {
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
    if (kind === 'close' || kind === 'resolve-risk') {
      const caseId = form.dataset.caseId;
      const path = kind === 'close' ? 'close' : `risks/${encodeURIComponent(form.dataset.riskId)}/resolution`;
      const body = kind === 'close' ? { summary: String(data.get('summary') ?? '').trim(), sourcesReviewed: data.has('sourcesReviewed') }
        : { summary: String(data.get('summary') ?? '').trim(), reference: String(data.get('reference') ?? '').trim() };
      await api(`court/cases/${encodeURIComponent(caseId)}/${path}`, { method: 'POST', body, identity });
      identity.signal.throwIfAborted();
      await fetchCaseDetail(api, identity, caseId);
      if (!identity.signal.aborted) {
        redrawCourt(state);
        notify(kind === 'close' ? 'Case closed and recorded in memory.' : 'Resolution recorded.');
        if (kind === 'close') await reload?.();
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
