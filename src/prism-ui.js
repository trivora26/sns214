const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

const fields = { component: 'Component', delayDays: 'Delay (days)', scheduleImpact: 'Schedule impact', mitigation: 'Mitigation' };

function packageFields(values = {}) {
  return '<dl>' + Object.entries(fields).filter(([key]) => values?.[key] != null)
    .map(([key, label]) => `<dt>${label}</dt><dd>${escapeHtml(values[key])}</dd>`).join('') + '</dl>';
}

function choice(name, options) {
  return `<label>${fields[name]}<select name="${name}">${options.map(option => `<option>${option}</option>`).join('')}</select></label>`;
}

function options(values) {
  return values.map(value => `<option>${escapeHtml(value)}</option>`).join('');
}

function proposal(sources, departments, components) {
  return `<form data-prism="propose">
    <label>Private source<select name="sourceId" required>${sources.map(source => `<option value="${escapeHtml(source.id)}">${escapeHtml(source.title)}</option>`).join('')}</select></label>
    <label>Recipient department<select name="recipientDepartment" required>${options(departments)}</select></label>
    <div><label for="prism-component">Component</label><select id="prism-component" name="component" required>${options(components)}</select></div>
    <label>Delay (days)<input name="delayDays" type="number" min="0" max="365" step="1" required></label>
    ${choice('scheduleImpact', ['none', 'possible', 'confirmed'])}
    ${choice('mitigation', ['none', 'planned', 'in-progress', 'complete'])}
    <label>Expires at (local time)<input name="expiresAt" type="datetime-local" required></label>
    <p>Purpose · Delivery planning</p><button class="button primary">Propose release</button><p class="form-error" role="alert"></p>
  </form>`;
}

function outgoingCard(item, sources, actor) {
  const reviewer = actor?.role === 'reviewer';
  const canRevoke = reviewer || actor?.id === item.proposedBy;
  const actions = [];
  const expired = Date.parse(item.expiresAt) <= Date.now();
  if (reviewer && item.status === 'pending') {
    if (!expired && item.proposedBy !== actor.id) actions.push('approve');
    actions.push('reject');
  }
  if (canRevoke && ['pending', 'approved'].includes(item.status)) actions.push('revoke');
  const status = expired && ['pending', 'approved'].includes(item.status) ? 'expired' : item.status;
  const title = sources.find(source => source.id === item.sourceId)?.title ?? item.sourceId;
  return `<article><h3>${escapeHtml(title)} → ${escapeHtml(item.recipientDepartment)}</h3>
    <p>${escapeHtml(status)} · ${escapeHtml(item.purpose)} · Expires ${escapeHtml(item.expiresAt)}</p>
    ${packageFields(item.fields)}${actions.map(action => `<button type="button" class="button" data-prism-action="${action}:${escapeHtml(item.id)}">${action[0].toUpperCase() + action.slice(1)}</button>`).join(' ')}</article>`;
}

export function renderPrism({ actor, state = {}, result, error }) {
  const { sources = [], outgoing = [], incoming = [], departments = [], components = [], discoveries = [] } = state ?? {};
  const message = value => escapeHtml(typeof value === 'string' ? value : value?.message);
  return `<section class="prism-ui">
    <div class="page-heading"><div><div class="eyebrow">ECHO PRISM · ${escapeHtml(actor?.department)}</div><h1>Privacy Control Center</h1><p>Release specific delivery facts while keeping original sources in your department.</p></div><button class="button" data-action="refresh-prism">Refresh sharing</button></div>
    ${error ? `<p role="alert">${message(error)}</p>` : ''}
    ${result ? `<p role="status">${message(result) || 'Request completed.'}</p>` : ''}
    <section data-live-release="inbox"><h2>Released packages</h2>${incoming.map(item => `<article><h3>Delivery update from ${escapeHtml(item.originDepartment)}</h3>${packageFields(item.fields)}<p>Approved for delivery planning · Expires ${escapeHtml(new Date(item.expiresAt).toLocaleString())}</p>
    <button class="button" data-action="package:${escapeHtml(item.id)}">Inspect approved package</button></article>`).join('') || '<p>No released packages available.</p>'}</section>
    <section data-live-release="discoveries"><h2>Cross-department discoveries</h2>${discoveries.map(item => `<article><h3>${escapeHtml(item.component)} · Historical delivery disruption</h3>
      <p>${escapeHtml(item.why)} ${escapeHtml(item.difference)}</p><blockquote>${escapeHtml(item.historical.quote)}</blockquote>
      <div class="row-actions"><button class="button" data-action="evidence:${escapeHtml(item.historical.sourceId)}:${escapeHtml(item.historical.versionId)}">${escapeHtml(item.historical.title)}</button>
      <button class="button" data-action="package:${escapeHtml(item.packageId)}">Inspect approved package</button></div></article>`).join('') || '<p>No related incidents found in your vault.</p>'}</section>
    <section><h2>Propose a release</h2>${actor?.role === 'reader' ? '<p>This account can view approved packages.</p>' : sources.length
      ? proposal(sources, departments.filter(department => department !== actor?.department), components) : '<p>Add a private source in Knowledge Library to propose a release.</p>'}</section>
    <section><h2>Outgoing releases</h2>${outgoing.map(item => outgoingCard(item, sources, actor)).join('') || '<p>No outgoing releases.</p>'}</section></section>`;
}
