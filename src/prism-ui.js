import { esc, icon, status, statusTone, statusGlyph, tag, dept, deptName, time, notice, inspector, cap } from './ui.js';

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
    <p class="hint">Expiry must be in the future and within 90 days.</p>
    <p>Purpose · Delivery planning</p>
    <button class="button primary">Propose release</button>
    <p class="form-error" role="alert"></p>
  </form>`;
}

function outgoingCard(item, sources, actor) {
  const reviewer = actor?.role === 'reviewer';
  const canRevoke = reviewer || actor?.id === item.proposedBy;
  const expired = Date.parse(item.expiresAt) <= Date.now();
  const s = expired && ['pending', 'approved'].includes(item.status) ? 'expired' : item.status;
  const actions = [];
  if (reviewer && item.status === 'pending') {
    if (!expired && item.proposedBy !== actor.id) actions.push(['approve', 'Approve', 'button primary']);
    actions.push(['reject', 'Reject', 'button']);
  }
  if (canRevoke && ['pending', 'approved'].includes(item.status)) actions.push(['revoke', 'Revoke', 'button danger-outline']);
  const title = sources.find((source) => source.id === item.sourceId)?.title ?? item.sourceId;
  const extra = [
    item.note ? `<p>Review note: ${esc(item.note)}</p>` : '',
    item.closedBy ? `<p>Closed by ${esc(item.closedBy)} · ${time(item.closedAt)}</p>` : '',
    s === 'invalidated' ? '<p>The source version changed or is no longer usable.</p>' : '',
  ].join('');
  return `<article class="release">
    <h3>${esc(title)} → ${esc(item.recipientDepartment)}</h3>
    <p class="release-state status status-${statusTone(s)}">${icon(statusGlyph(s))}${esc(s)} · ${esc(item.purpose)}</p>
    <dl class="release-grid">
      <div><dt>Source department</dt><dd>${dept(item.ownerDepartment)}</dd></div>
      <div><dt>Recipient</dt><dd>${dept(item.recipientDepartment)}</dd></div>
      <div><dt>Purpose</dt><dd>${esc(item.purpose)}</dd></div>
      <div><dt>Proposed by</dt><dd>${esc(item.proposedBy)}</dd></div>
      <div><dt>Proposed</dt><dd>${time(item.proposedAt)}</dd></div>
      <div><dt>Reviewer</dt><dd>${esc(item.reviewedBy ?? (item.status === 'pending' ? 'Not yet reviewed' : 'Not reviewed'))}</dd></div>
      <div><dt>Reviewed</dt><dd>${time(item.reviewedAt)}</dd></div>
      <div><dt>Expires</dt><dd>${time(item.expiresAt)}</dd></div>
    </dl>
    ${packageFields(item.fields)}
    ${extra}
    <div class="row-actions"><button class="button quiet" data-action="evidence:${esc(item.sourceId)}:${esc(item.versionId)}">${icon('book-open')}Open source evidence</button>${actions.map(([action, label, css]) => `<button type="button" class="${css}" data-prism-action="${action}:${esc(item.id)}">${esc(label)}</button>`).join('')}</div>
    ${inspector([['Release ID', item.id], ['Package ID', item.packageId], ['Source version ID', item.versionId], ['Source version SHA-256', item.versionHash]])}
  </article>`;
}

function inboxSection(incoming) {
  return `<section class="panel" data-live-release="inbox"><h2>Released packages</h2>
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
    </article>`).join('') || '<p>No released packages available.</p>'}
  </section>`;
}

function discoveriesSection(discoveries) {
  return `<section class="panel" data-live-release="discoveries"><h2>Cross-department discoveries</h2>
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
    </article>`).join('') || '<p>No related incidents found in your vault.</p>'}
  </section>`;
}

function proposeSection(actor, sources, departments, components) {
  return `<section class="panel"><h2>Propose a release</h2>
    ${actor?.role === 'reader' ? '<p>This account can view approved packages.</p>'
      : sources.length ? proposal(sources, departments.filter((department) => department !== actor?.department), components)
        : '<p>Add a private source in Knowledge Library to propose a release.</p>'}
  </section>`;
}

function outgoingSection(outgoing, sources, actor) {
  return `<section class="panel"><h2>Outgoing releases</h2>
    ${outgoing.map((item) => outgoingCard(item, sources, actor)).join('') || '<p>No outgoing releases.</p>'}
  </section>`;
}

const orders = {
  reviewer: ['outgoing', 'inbox', 'discoveries', 'propose'],
  reader: ['inbox', 'discoveries', 'propose', 'outgoing'],
  contributor: ['propose', 'outgoing', 'inbox', 'discoveries'],
};

export function renderPrism({ actor, state = {} }) {
  const { sources = [], outgoing = [], incoming = [], departments = [], components = [], discoveries = [] } = state ?? {};
  const order = orders[actor?.role] ?? ['inbox', 'discoveries', 'propose', 'outgoing'];
  const sections = {
    outgoing: outgoingSection(outgoing, sources, actor),
    inbox: inboxSection(incoming),
    discoveries: discoveriesSection(discoveries),
    propose: proposeSection(actor, sources, departments, components),
  };
  return `<section class="prism-ui">
    <div class="page-heading"><div><h1>Privacy Control Center</h1><p>Release specific delivery facts while original sources stay in your department.</p></div><button class="button" data-action="refresh-prism">Refresh sharing</button></div>
    ${dept(actor?.department)}
    <section class="panel"><h2>What stays private and what is shared</h2>
      <dl class="boundary">
        <div><dt>${icon('lock')}Private</dt><dd>Original sources stay in the ${esc(actor?.department)} vault. Other departments cannot open them.</dd></div>
        <div><dt>${icon('file-diff')}Derived</dt><dd>A release is four facts a person types: component, delay, schedule impact and mitigation. They are not extracted automatically, so reviewers check them against the source.</dd></div>
        <div><dt>${icon('share-2')}Shared</dt><dd>After a different reviewer identity approves, the recipient department can read those four facts for delivery planning until the expiry.</dd></div>
      </dl>
      <p class="hint">Revoking stops future access. It cannot recall what someone already read or copied.</p>
    </section>
    ${order.map((key) => sections[key]).join('')}
  </section>`;
}
