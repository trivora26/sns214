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

function outgoingCard(item, sources, actor, vault) {
  const reviewer = actor?.role === 'reviewer';
  const canRevoke = reviewer || actor?.id === item.proposedBy;
  const now = Date.now();
  const expired = Date.parse(item.expiresAt) <= now;
  const s = expired && ['pending', 'approved'].includes(item.status) ? 'expired' : item.status;
  const actions = [];
  if (reviewer && item.status === 'pending') {
    if (!expired && item.proposedBy !== actor.id) actions.push(['approve', 'Approve', 'button primary']);
    actions.push(['reject', 'Reject', 'button']);
  }
  if (canRevoke && ['pending', 'approved'].includes(item.status)) actions.push(['revoke', 'Revoke', 'button danger-outline']);
  const title = sources.find((source) => source.id === item.sourceId)?.title ?? item.sourceId;
  const draftedVersion = vault?.sources?.find((entry) => entry.id === item.sourceId)?.versions?.find((entry) => entry.id === item.versionId);
  const warnings = pendingWarnings(item, vault, actor, now);
  const extra = [
    item.reason ? `<p>Reason for sharing: ${esc(item.reason)}</p>` : '',
    item.note ? `<p>Review note: ${esc(item.note)}</p>` : '',
    item.closedBy ? `<p>Closed by ${esc(item.closedBy)} · ${time(item.closedAt)}</p>` : '',
    s === 'invalidated' ? '<p>The source version changed or is no longer usable.</p>' : '',
  ].join('');
  // On phones the record keeps version, recipient and expiry in view; the rest of
  // its metadata sits behind "Release details" (see foldToggle in ui.js).
  return `<article class="release fold">
    <h3>${esc(title)} → ${esc(item.recipientDepartment)}</h3>
    <p class="release-state status status-${statusTone(s)}">${icon(statusGlyph(s))}${esc(s)} · ${esc(item.purpose)}</p>
    ${warnings.join('')}
    <dl class="release-grid">
      <div class="fold-body"><dt>Source department</dt><dd>${dept(item.ownerDepartment)}</dd></div>
      <div><dt>Source version</dt><dd>${draftedVersion?.number != null ? `v${esc(draftedVersion.number)}` : 'Not available'}</dd></div>
      <div><dt>Recipient</dt><dd>${dept(item.recipientDepartment)}</dd></div>
      <div class="fold-body"><dt>Purpose</dt><dd>${esc(item.purpose)}</dd></div>
      <div class="fold-body"><dt>Proposed by</dt><dd>${esc(item.proposedBy)}</dd></div>
      <div class="fold-body"><dt>Proposed</dt><dd>${time(item.proposedAt)}</dd></div>
      <div class="fold-body"><dt>Reviewer</dt><dd>${esc(item.reviewedBy ?? (item.status === 'pending' ? 'Not yet reviewed' : 'Not reviewed'))}</dd></div>
      <div class="fold-body"><dt>Reviewed</dt><dd>${time(item.reviewedAt)}</dd></div>
      <div><dt>Expires</dt><dd>${time(item.expiresAt)}</dd></div>
    </dl>
    ${packageFields(item.fields)}
    ${extra}
    ${foldToggle('Release details', `${title} to ${deptName(item.recipientDepartment)}, ${s}`)}
    <div class="row-actions"><button class="button quiet" data-action="evidence:${esc(item.sourceId)}:${esc(item.versionId)}">${icon('book-open')}Open source evidence</button>${actions.map(([action, label, css]) => `<button type="button" class="${css}" data-prism-action="${action}:${esc(item.id)}">${esc(label)}</button>`).join('')}</div>
    ${inspector([['Release ID', item.id], ['Package ID', item.packageId], ['Source version ID', item.versionId], ['Source version SHA-256', item.versionHash]])}
  </article>`;
}

function inboxSection(incoming) {
  return `<section class="section-block" data-live-release="inbox"><h2>Released packages</h2>
    ${incoming.map((item) => `<article class="release">
      <h3>Delivery update from ${esc(item.originDepartment)}</h3>
      ${tag('Shared with your department', 'share-2')}
      ${packageFields(item.fields)}
      <dl class="release-grid">
        <div><dt>Source department</dt><dd>${dept(item.originDepartment)}</dd></div>
        <div><dt>Recipient</dt><dd>${dept(item.recipientDepartment)}</dd></div>
        <div><dt>Purpose</dt><dd>${esc(item.purpose)}</dd></div>
        <div><dt>Approved</dt><dd>${time(item.approvedAt)}</dd></div>
        <div><dt>Expires</dt><dd>${time(item.expiresAt)}</dd></div>
      </dl>
      <button class="button" data-action="package:${esc(item.id)}">${icon('book-open')}Inspect approved package</button>
    </article>`).join('') || empty('No released packages available.', {
      purpose: 'Approved delivery packages released to your department appear here.',
      reason: 'No active package has been approved for your department, or earlier packages expired or were revoked.',
      nextAction: 'Wait for an origin reviewer to approve a delivery release.',
      outcome: 'Approved facts become readable here until their expiry.',
      kind: 'sharing',
    })}
  </section>`;
}

function discoveriesSection(discoveries) {
  return `<section class="section-block" data-live-release="discoveries"><h2>Cross-department discoveries</h2>
    ${discoveries.map((item) => `<article class="release">
      <h3>${esc(item.component)} · Historical delivery disruption</h3>
      ${notice('info', 'Possible relationship, not a verified root cause', 'Compare the conditions before reusing a response.')}
      <p>${esc(item.why)}</p>
      <p>${esc(item.difference)}</p>
      <blockquote>${esc(item.historical.quote)}</blockquote>
      <div class="row-actions">
        <button class="button" data-action="evidence:${esc(item.historical.sourceId)}:${esc(item.historical.versionId)}">${icon('book-open')}${esc(item.historical.title)}</button>
        <button class="button" data-action="package:${esc(item.packageId)}">${icon('book-open')}Inspect approved package</button>
      </div>
    </article>`).join('') || empty('No related incidents found in your vault.', {
      purpose: 'Matches between your vault incidents and approved delivery packages appear here.',
      reason: 'Either no approved package is active or no historical incident in your vault matches its component.',
      nextAction: 'When an approved package matches a component in your department vault, it appears automatically.',
      outcome: 'You can compare past incidents side by side without exposing either vault.',
      kind: 'radar',
    })}
  </section>`;
}

function proposeSection(actor, sources, departments, components) {
  return `<section class="section-block"><h2>Propose a release</h2>
    ${actor?.role === 'reader' ? '<p>This account can view approved packages.</p>'
      : sources.length ? (actor?.role === 'reviewer'
        // A reviewer's next task is the queue above; on phones the form waits behind a toggle.
        ? `<div class="fold propose-fold">${foldToggle('Open the release form')}<div class="fold-body">${proposal(sources, departments.filter((department) => department !== actor?.department), components)}</div></div>`
        : proposal(sources, departments.filter((department) => department !== actor?.department), components))
        : empty('No private sources in your vault', {
          purpose: 'Release proposals start from a private source in your department.',
          reason: 'Your vault does not hold any source records yet.',
          nextAction: 'Add a private source in Knowledge Library.',
          outcome: 'You can then propose four delivery facts for independent review.',
          actionHtml: '<a class="button" href="#library">Go to Knowledge Library</a>',
          kind: 'sharing',
        })}
  </section>`;
}

function outgoingSection(outgoing, sources, actor, vault) {
  return `<section class="section-block"><h2>Outgoing releases</h2>
    ${outgoing.map((item) => outgoingCard(item, sources, actor, vault)).join('') || empty('No outgoing releases.', {
      purpose: 'Proposed, approved, rejected and revoked releases from your department appear here.',
      reason: 'No delivery release has been proposed from this vault yet.',
      nextAction: actor?.role === 'reader' ? 'Contributors and reviewers in the origin department manage outgoing releases.' : 'Complete the release proposal form to submit four facts for review.',
      outcome: 'A separate reviewer must approve before any recipient department can read them.',
      kind: 'sharing',
    })}
  </section>`;
}

const orders = {
  reviewer: ['outgoing', 'inbox', 'discoveries', 'propose'],
  reader: ['inbox', 'discoveries', 'propose', 'outgoing'],
  contributor: ['propose', 'outgoing', 'inbox', 'discoveries'],
};

export function renderPrism({ actor, state = {}, vault }) {
  const { sources = [], outgoing = [], incoming = [], departments = [], components = [], discoveries = [] } = state ?? {};
  const order = orders[actor?.role] ?? ['inbox', 'discoveries', 'propose', 'outgoing'];
  const sections = {
    outgoing: outgoingSection(outgoing, sources, actor, vault),
    inbox: inboxSection(incoming),
    discoveries: discoveriesSection(discoveries),
    propose: proposeSection(actor, sources, departments, components),
  };
  return `<section class="prism-ui">
    <div class="page-heading"><div><h1>Privacy Control Center</h1><p>Release specific delivery facts while original sources stay in your department.</p></div><button class="button" data-action="refresh-prism">Refresh sharing</button></div>
    <div class="prism-context">${dept(actor?.department)}<span class="meta">${esc(actor?.role === 'reader' ? 'You read facts other departments approve for you.' : 'You manage what leaves this department.')}</span></div>
    <section class="section-block boundary-section fold"><h2>What stays private and what is shared</h2>
      ${foldToggle('How sharing works')}
      <div class="fold-body boundary-body">${boundaryArt({ tone: 'light' })}</div>
      <p class="hint">Revoking stops future access. It cannot recall what someone already read or copied.</p>
    </section>
    ${order.map((key) => sections[key]).join('')}
  </section>`;
}
