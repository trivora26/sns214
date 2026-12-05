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

function proposal(sources) {
  return `<form data-prism="propose">
    <label>Private source<select name="sourceId" required>${sources.map(source => `<option value="${escapeHtml(source.id)}">${escapeHtml(source.title)}</option>`).join('')}</select></label>
    <label>Recipient department<input name="recipientDepartment" required></label>
    <label>Component<input name="component" required></label>
    <label>Delay (days)<input name="delayDays" type="number" min="0" step="1" required></label>
    ${choice('scheduleImpact', ['none', 'possible', 'confirmed'])}
    ${choice('mitigation', ['none', 'planned', 'in-progress', 'complete'])}
    <label>Expires at (local time)<input name="expiresAt" type="datetime-local" required></label>
    <p>Purpose · delivery-planning</p><button>Propose release</button>
  </form>`;
}

function outgoingCard(item, sources) {
  const actions = item.status === 'pending' ? ['approve', 'reject'] : item.status === 'approved' ? ['revoke'] : [];
  const title = sources.find(source => source.id === item.sourceId)?.title ?? item.sourceId;
  return `<article><h3>${escapeHtml(title)} → ${escapeHtml(item.recipientDepartment)}</h3>
    <p>${escapeHtml(item.status)} · ${escapeHtml(item.purpose)} · Expires ${escapeHtml(item.expiresAt)}</p>
    ${packageFields(item.fields)}${actions.map(action => `<button type="button" data-prism-action="${action}:${escapeHtml(item.id)}">${action[0].toUpperCase() + action.slice(1)}</button>`).join(' ')}</article>`;
}

export function renderPrism({ actor, state = {}, result, error }) {
  const { sources = [], outgoing = [], incoming = [] } = state ?? {};
  const message = value => escapeHtml(typeof value === 'string' ? value : value?.message);
  return `<section class="prism-ui"><h1>Prism</h1><p>${escapeHtml(actor?.department)}</p>
    ${error ? `<p role="alert">${message(error)}</p>` : ''}
    ${result ? `<p role="status">${message(result) || 'Request completed.'}</p>` : ''}
    <section><h2>Private vault</h2>${sources.length ? proposal(sources) : '<p>No private sources available.</p>'}</section>
    <section><h2>Outgoing releases</h2>${outgoing.map(item => outgoingCard(item, sources)).join('') || '<p>No outgoing releases.</p>'}</section>
    <section><h2>Released packages</h2>${incoming.map(item => `<article><h3>Package ${escapeHtml(item.id)}</h3>${packageFields(item.fields)}<p>Expires ${escapeHtml(item.expiresAt)}</p></article>`).join('') || '<p>No released packages available.</p>'}</section></section>`;
}
