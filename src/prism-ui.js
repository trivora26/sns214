import { esc, icon, status, statusTone, statusGlyph, tag, dept, deptName, time, notice, empty, inspector, cap, foldToggle } from './ui.js';
import { boundaryArt } from './art.js';

const fieldLabels = { component: 'Component', delayDays: 'Delay (days)', scheduleImpact: 'Schedule impact', mitigation: 'Mitigation' };

export function packageFields(values = {}) {
  return `<dl class="release-grid">${Object.entries(fieldLabels).filter(([key]) => values?.[key] != null)
    .map(([key, label]) => `<div><dt>${esc(label)}</dt><dd>${esc(values[key])}</dd></div>`).join('')}</dl>`;
}

const options = (values) => values.map((value) => `<option value="${esc(value)}">${esc(cap(value))}</option>`).join('');

function proposal(sources, departments, components) {
  return `<form data-prism="propose" class="form-grid">
    <div class="field"><label for="prism-source">Private source</label><select id="prism-source" name="sourceId" required>${sources.map((source) => `<option value="${esc(source.id)}">${esc(source.title)}</option>`).join('')}</select></div>
    <div class="field"><label for="prism-recipient">Recipient department</label><select id="prism-recipient" name="recipientDepartment" required><option value="">Select a department</option>${departments.map((department) => `<option value="${esc(department)}">${esc(deptName(department))}</option>`).join('')}</select></div>
    <div class="field"><label for="prism-component">Component</label><select id="prism-component" name="component" required>${components.map((component) => `<option value="${esc(component)}">${esc(component)}</option>`).join('')}</select></div>
    <div class="field"><label for="prism-delay">Delay (days)</label><input id="prism-delay" name="delayDays" type="number" min="0" max="365" step="1" required></div>
    <div class="field"><label for="prism-impact">Schedule impact</label><select id="prism-impact" name="scheduleImpact" required>${options(['none', 'possible', 'confirmed'])}</select></div>
    <div class="field"><label for="prism-mitigation">Mitigation</label><select id="prism-mitigation" name="mitigation" required>${options(['none', 'planned', 'in-progress', 'complete'])}</select></div>
    <div class="field"><label for="prism-expires">Expires at (local time)</label><input id="prism-expires" name="expiresAt" type="datetime-local" required></div>
    <div class="field field-wide"><label for="prism-reason">Reason for sharing (optional)</label><input id="prism-reason" name="reason" type="text" maxlength="280" placeholder="Why this update is needed for delivery planning"></div>
    <p class="hint">Expiry must be in the future and within 90 days. Reason (up to 280 characters) stays in your department and is never shared with recipients.</p>
    <p>Purpose · Delivery planning</p>
    <button class="button primary">Propose release</button>
    <p class="form-error" role="alert"></p>
  </form>`;
}

const expiryWarningMs = 24 * 3_600_000;

function pendingWarnings(item, vault, actor, now) {
  if (item.status !== 'pending') return [];
  const warnings = [];
  const expiresMs = Date.parse(item.expiresAt);
  const expired = expiresMs <= now;
  if (expired) {
    warnings.push(notice('warning', 'Expired before review', 'This proposal expired before review and cannot be approved. Reject or revoke it and propose again.'));
  } else if (expiresMs - now <= expiryWarningMs) {
    warnings.push(notice('warning', 'Expires within 24 hours', 'This proposal is close to expiring. Once expired, it cannot be approved.'));
  }
  if (vault && Array.isArray(vault.sources)) {
    const vaultSource = vault.sources.find((entry) => entry.id === item.sourceId);
    const draftedVersion = vaultSource?.versions?.find((entry) => entry.id === item.versionId);
    const currentVersion = vaultSource?.versions?.find((entry) => entry.id === vaultSource.current);
    if (!vaultSource || !currentVersion) {
      warnings.push(notice('warning', 'Source unavailable', 'The source behind this proposal is no longer in your vault, so it cannot be approved.'));
    } else if (!['active', 'confirmed valid', 'updated'].includes(vaultSource.status)) {
      warnings.push(notice('warning', 'Source is not usable', `The source status is ${vaultSource.status}, so this proposal cannot be approved.`));
    } else if (currentVersion.id !== item.versionId || currentVersion.hash !== item.versionHash) {
      const from = draftedVersion?.number != null ? `v${draftedVersion.number}` : 'an earlier version';
      warnings.push(notice('warning', 'Source changed since draft', `This proposal was drafted from ${from}, while the current version is v${currentVersion.number}. Reject or revoke it and propose again.`));
    }
    const inReview = (vault.changes ?? []).some((change) => change.status === 'review required'
      && (change.sourceId === item.sourceId || change.affected?.some((hit) => hit.sourceId === item.sourceId)));
    if (inReview) {
      warnings.push(notice('warning', 'Source is under review', 'An open Memory PR affects this source. Resolve that review before approving this disclosure.'));
    }
  }
  if (!expired && actor?.role === 'reviewer' && item.proposedBy === actor.id) {
    warnings.push(notice('info', 'Separate reviewer required', 'You proposed this disclosure, so another reviewer must approve it.'));
  }
  return warnings;
}

// The state a track shows. `expired` is derived; `withdrawn` is a revocation of a
// proposal nobody approved. Line styles (CSS) differ by pattern as well as colour.
export function trackState(item, now = Date.now()) {
  const expired = Date.parse(item.expiresAt) <= now;
  if (['pending', 'approved'].includes(item.status) && expired) return 'expired';
  if (item.status === 'revoked' && !item.reviewedAt) return 'withdrawn';
  return item.status;
}

const LINE = { approved: 'live', pending: 'pending', expired: 'expired', revoked: 'cut', withdrawn: 'cut', rejected: 'cut', invalidated: 'cut' };
const short = (at) => {
  const value = new Date(at ?? NaN);
  return Number.isNaN(value.getTime()) ? '' : `<time datetime="${esc(at)}">${esc(new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(value))}</time>`;
};

function recipientText(item, s) {
  if (s === 'approved') return `Live · until ${short(item.expiresAt)}`;
  if (s === 'pending') return `Not released · expires ${short(item.expiresAt)}`;
  if (s === 'expired') return `Expired ${short(item.expiresAt)}`;
  if (s === 'revoked') return `Revoked ${short(item.closedAt)}`;
  if (s === 'withdrawn') return `Withdrawn ${short(item.closedAt)} · never released`;
  if (s === 'rejected') return 'Rejected · never released';
  if (s === 'invalidated') return 'Invalidated · source changed';
  return esc(cap(s));
}

function gateText(item, s) {
  if (item.reviewedAt && item.status !== 'rejected') return `${esc(item.reviewedBy ?? 'Reviewer')} · ${short(item.reviewedAt)}`;
  if (item.status === 'rejected') return `Rejected${item.reviewedBy ? ` by ${esc(item.reviewedBy)}` : ''}`;
  if (s === 'pending') return 'Waiting';
  return 'Never approved';
}

const GATE_MARK = {
  passed: '<path d="M6 12.5 l4 4 l8 -9" class="gate-tick" />',
  waiting: '<path d="M12 7 v5 l3 2" class="gate-tick" />',
  closed: '<path d="M7.5 7.5 l9 9 M16.5 7.5 l-9 9" class="gate-tick" />',
};
const gateMark = (kind) => `<svg class="gate-mark gate-${kind}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="1.5" y="1.5" width="21" height="21" rx="5" class="gate-box" />${GATE_MARK[kind]}</svg>`;

// Four released fields as a compact column of labelled values.
export const fieldChips = (values = {}) => `<dl class="field-chips">${Object.entries(fieldLabels).filter(([key]) => values?.[key] != null)
  .map(([key, label]) => `<div><dt>${esc(label)}</dt><dd>${esc(values[key])}</dd></div>`).join('')}</dl>`;

// One release drawn across the boundary: source → fields → approval → boundary → recipient.
// Owner view only: it names the source. `actions` are buttons placed on the track.
export function ownerTrack(item, { title, versionNumber, versions = 1, actions = {} } = {}, now = Date.now()) {
  const s = trackState(item, now);
  const gate = item.reviewedAt && item.status !== 'rejected' ? 'passed' : s === 'pending' ? 'waiting' : 'closed';
  return `<ol class="track line-${LINE[s] ?? 'cut'}" aria-label="Release path, ${esc(s)}">
    <li class="track-step step-source"><span class="step-label">Source · private</span>
      <button type="button" class="sheet${versions > 1 ? ' sheet-stack' : ''}" data-action="evidence:${esc(item.sourceId)}:${esc(item.versionId)}" aria-label="Open source evidence: ${esc(title)}">
        <span class="sheet-title">${esc(title)}</span><span class="sheet-ver">${versionNumber != null ? `v${esc(versionNumber)}` : 'Version unavailable'}</span>
      </button>${actions.source ?? ''}</li>
    <li class="track-step step-fields"><span class="step-label">Released fields</span>${fieldChips(item.fields)}</li>
    <li class="track-step step-gate"><span class="step-label">Approval</span>
      <span class="gate">${gateMark(gate)}<span>${gateText(item, s)}</span></span>${actions.gate ?? ''}</li>
    <li class="track-wall"><span class="step-label">Boundary</span><span class="visually-hidden">Leaves ${esc(deptName(item.ownerDepartment))}</span></li>
    <li class="track-step step-recipient"><span class="step-label">Recipient</span>${dept(item.recipientDepartment)}
      <span class="track-end">${recipientText(item, s)}</span>${actions.recipient ?? ''}</li>
  </ol>`;
}

// Recipient view: released fields, origin department, approval and expiry. Nothing about the source.
export function recipientTrack(item, actionHtml = '') {
  return `<ol class="track line-live" aria-label="Released to your department">
    <li class="track-step step-origin"><span class="step-label">From</span>${dept(item.originDepartment)}</li>
    <li class="track-step step-fields"><span class="step-label">Released fields</span>${fieldChips(item.fields)}</li>
    <li class="track-step step-gate"><span class="step-label">Approval</span><span class="gate">${gateMark('passed')}<span>${short(item.approvedAt)}</span></span></li>
    <li class="track-wall"><span class="step-label">Boundary</span></li>
    <li class="track-step step-recipient"><span class="step-label">You</span>${dept(item.recipientDepartment)}
      <span class="track-end">Live · until ${short(item.expiresAt)}</span>${actionHtml}</li>
  </ol>`;
}

function outgoingCard(item, sources, actor, vault) {
  const reviewer = actor?.role === 'reviewer';
  const canRevoke = reviewer || actor?.id === item.proposedBy;
  const now = Date.now();
  const expired = Date.parse(item.expiresAt) <= now;
  const s = expired && ['pending', 'approved'].includes(item.status) ? 'expired' : item.status;
  const button = (action, label, css) => `<button type="button" class="${css}" data-prism-action="${action}:${esc(item.id)}">${esc(label)}</button>`;
  const gateActions = [];
  if (reviewer && item.status === 'pending') {
    if (!expired && item.proposedBy !== actor.id) gateActions.push(button('approve', 'Approve', 'button primary'));
    gateActions.push(button('reject', 'Reject', 'button'));
  }
  const revoke = canRevoke && ['pending', 'approved'].includes(item.status) ? button('revoke', 'Revoke', 'button danger-outline') : '';
  const title = sources.find((entry) => entry.id === item.sourceId)?.title ?? item.sourceId;
  const vaultSource = vault?.sources?.find((entry) => entry.id === item.sourceId);
  const draftedVersion = vaultSource?.versions?.find((entry) => entry.id === item.versionId);
  const warnings = pendingWarnings(item, vault, actor, now);
  return `<article class="release track-card state-${esc(trackState(item, now))} fold">
    <div class="track-head"><h3>${esc(title)} → ${esc(item.recipientDepartment)}</h3>
      <p class="release-state status status-${statusTone(s)}">${icon(statusGlyph(s))}${esc(s)} · ${esc(item.purpose)}</p></div>
    ${warnings.join('')}
    ${ownerTrack(item, { title, versionNumber: draftedVersion?.number, versions: vaultSource?.versions?.length ?? 1, actions: {
      gate: gateActions.length ? `<span class="track-actions">${gateActions.join('')}</span>` : '',
      recipient: revoke ? `<span class="track-actions">${revoke}</span>` : '',
    } }, now)}
    ${item.reason ? `<p class="track-note">Reason for sharing: ${esc(item.reason)}</p>` : ''}
    ${item.note ? `<p class="track-note">Review note: ${esc(item.note)}</p>` : ''}
    ${foldToggle('Release details', `${title} to ${deptName(item.recipientDepartment)}, ${s}`)}
    <dl class="release-grid fold-body">
      <div><dt>Proposed by</dt><dd>${esc(item.proposedBy)} · ${time(item.proposedAt)}</dd></div>
      <div><dt>Expires</dt><dd>${time(item.expiresAt)}</dd></div>
      ${item.closedBy ? `<div><dt>Closed by</dt><dd>${esc(item.closedBy)} · ${time(item.closedAt)}</dd></div>` : ''}
    </dl>
    <div class="fold-body">${inspector([['Release ID', item.id], ['Package ID', item.packageId], ['Source version ID', item.versionId], ['Source version SHA-256', item.versionHash], ['Source department', item.ownerDepartment]])}</div>
  </article>`;
}

function inboxSection(incoming) {
  return `<section class="section-block track-section" data-live-release="inbox"><h2>Released packages</h2>
    ${incoming.map((item) => `<article class="release track-card state-approved">
      <div class="track-head"><h3>Delivery update from ${esc(item.originDepartment)}</h3></div>
      ${recipientTrack(item, `<span class="track-actions"><button class="button quiet" data-action="package:${esc(item.id)}">${icon('book-open')}Inspect approved package</button></span>`)}
    </article>`).join('') || '<p class="empty-line">No released packages available.</p>'}
  </section>`;
}

function discoveriesSection(discoveries) {
  return `<section class="section-block" data-live-release="discoveries"><h2>Cross-department discoveries</h2>
    ${discoveries.map((item) => `<article class="release match-card">
      <h3>${esc(item.component)} · Historical delivery disruption</h3>
      <div class="match-shape">
        <button type="button" class="sheet" data-action="evidence:${esc(item.historical.sourceId)}:${esc(item.historical.versionId)}" aria-label="Open your incident: ${esc(item.historical.title)}"><span class="sheet-kind">Your incident</span><span class="sheet-title">${esc(item.historical.title)}</span></button>
        <div class="match-join"><span class="join-line" aria-hidden="true"></span><ul class="shared-words" aria-label="Shared component"><li>${esc(item.component)}</li></ul><span class="join-label">possible match · not a verified cause</span></div>
        <button type="button" class="sheet" data-action="package:${esc(item.packageId)}" aria-label="Inspect approved package from ${esc(item.originDepartment ?? 'the releasing department')}"><span class="sheet-kind">Released package</span><span class="sheet-title">${esc(item.component)}</span></button>
      </div>
      <details class="inspector"><summary>Why matched</summary><div><p>${esc(item.why)}</p><p>${esc(item.difference)}</p><blockquote>${esc(item.historical.quote)}</blockquote></div></details>
    </article>`).join('') || '<p class="empty-line">No related incidents in your vault.</p>'}
  </section>`;
}

function proposeControl(actor, sources, departments, components, formOpen = false) {
  if (actor?.role === 'reader') return '';
  if (!sources.length) return '<p class="empty-line">No private sources yet. <a href="#library">Add one in Knowledge Library</a>.</p>';
  return `<div class="propose-control">
    <button type="button" class="button" data-action="disclose:propose-panel" aria-expanded="${formOpen}" aria-controls="propose-panel">${icon('plus')}New release</button>
    <div id="propose-panel" class="propose-panel"${formOpen ? '' : ' hidden'}>${proposal(sources, departments.filter((department) => department !== actor?.department), components)}</div>
  </div>`;
}

function outgoingSection(outgoing, sources, actor, vault, departments, components, formOpen) {
  return `<section class="section-block track-section"><div class="section-head"><h2>Outgoing releases</h2></div>
    ${proposeControl(actor, sources, departments, components, formOpen)}
    ${outgoing.map((item) => outgoingCard(item, sources, actor, vault)).join('') || '<p class="empty-line">No outgoing releases.</p>'}
  </section>`;
}

const orders = {
  reviewer: ['outgoing', 'inbox', 'discoveries'],
  reader: ['inbox', 'discoveries'],
  contributor: ['outgoing', 'inbox', 'discoveries'],
};

export function renderPrism({ actor, state = {}, vault, formOpen = false }) {
  const { sources = [], outgoing = [], incoming = [], departments = [], components = [], discoveries = [] } = state ?? {};
  const order = orders[actor?.role] ?? orders.reader;
  const sections = {
    outgoing: () => outgoingSection(outgoing, sources, actor, vault, departments, components, formOpen),
    inbox: () => inboxSection(incoming),
    discoveries: () => discoveriesSection(discoveries),
  };
  return `<section class="prism-ui">
    <div class="page-heading"><div><h1>Privacy Control Center</h1></div><button class="button" data-action="refresh-prism">Refresh sharing</button></div>
    <div class="prism-context">${dept(actor?.department)}<span class="meta">${esc(actor?.role === 'reader' ? 'You read what others release to you.' : 'You decide what leaves.')}</span>
      <span class="meta protect">Revoking cannot recall what was already read.</span></div>
    ${order.map((key) => sections[key]()).join('')}
    <details class="about-view boundary-section"><summary>About this view</summary>
      <div class="about-body">${boundaryArt({ tone: 'light' })}
      <p class="hint">Releases carry four typed fields. A second person approves. Recipients never see the source.</p></div>
    </details>
  </section>`;
}
