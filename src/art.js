// Inline SVG illustration and data drawings. Colour comes only from CSS classes and
// presentation attributes: the CSP forbids inline style attributes, <style> in SVG
// and data: images. Every string that reaches markup goes through esc().
// Drawings take their data from the caller's own vault state only; nothing here
// caches identity-specific values between renders.
import { foldToggle } from './ui.js';

const esc = (text = '') => String(text ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Marker ids must be unique per document. The counter carries no data.
let artSeq = 0;
const nextId = (prefix) => `${prefix}-${++artSeq}`;

const arrowMarker = (id, cls) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1.5 L9 5 L1 8.5" class="${cls}" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></marker>`;

// Breaks a title into at most two lines of `max` characters for SVG text.
function wrapTitle(text, max = 23) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const lines = [''];
  for (const word of words) {
    const line = lines[lines.length - 1];
    if (!line) lines[lines.length - 1] = word;
    else if (`${line} ${word}`.length <= max) lines[lines.length - 1] = `${line} ${word}`;
    else if (lines.length < 2) lines.push(word);
    else { lines[1] = `${lines[1]} ${word}`; break; }
  }
  return lines.map((line) => (line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line));
}

/* ---------------------------------------------------------------------------
 * Empty-state drawing: an outlined slot, the action that fills it, the result.
 * ------------------------------------------------------------------------- */
export function emptyWorkflowArt() {
  const arrow = nextId('empty-arrow');
  return `<svg class="art-svg art-empty" viewBox="0 0 168 64" width="168" height="64" aria-hidden="true" focusable="false">
    <defs>${arrowMarker(arrow, 'art-arrow')}</defs>
    <rect x="4" y="12" width="40" height="40" rx="5" class="art-slot" />
    <path d="M52 32 H72" class="art-line" marker-end="url(#${arrow})" />
    <circle cx="84" cy="32" r="9" class="art-accent-ring" />
    <path d="M80 32 H88 M84 28 V36" class="art-accent-stroke" />
    <path d="M96 32 H116" class="art-line" marker-end="url(#${arrow})" />
    <rect x="124" y="12" width="40" height="40" rx="5" class="art-filled" />
    <path d="M132 24 H156 M132 32 H152 M132 40 H146" class="art-line" />
  </svg>`;
}

/* ---------------------------------------------------------------------------
 * Boundary illustration: private vault -> proposed facts -> human approval ->
 * authorized recipient. It is static, generic and data-free: it never names a
 * record, a count or a department-specific title, so it reads the same with an
 * empty vault and implies nothing about what exists.
 * ------------------------------------------------------------------------- */
const pictograms = {
  vault: (x, y) => `<g class="pict" transform="translate(${x} ${y})">
      <path d="M-30 -14 h18 l4 -5 h14" class="pict-soft" />
      <rect x="-34" y="-12" width="68" height="44" rx="5" class="pict-line" />
      <rect x="-28" y="-6" width="56" height="32" rx="3" class="pict-soft" />
      <circle cx="0" cy="10" r="9" class="pict-line" />
      <path d="M0 1 V4 M0 16 V19 M-9 10 H-6 M6 10 H9" class="pict-line" />
      <circle cx="0" cy="10" r="2.2" class="pict-accent-fill" />
      <path d="M-34 36 H34" class="pict-soft" />
    </g>`,
  facts: (x, y) => `<g class="pict" transform="translate(${x} ${y})">
      <rect x="-24" y="-18" width="48" height="54" rx="4" class="pict-dashed" />
      <rect x="-17" y="-9" width="6" height="6" rx="1" class="pict-accent" />
      <path d="M-6 -6 H16" class="pict-line" />
      <rect x="-17" y="3" width="6" height="6" rx="1" class="pict-accent" />
      <path d="M-6 6 H12" class="pict-line" />
      <rect x="-17" y="15" width="6" height="6" rx="1" class="pict-accent" />
      <path d="M-6 18 H14" class="pict-line" />
      <rect x="-17" y="27" width="6" height="6" rx="1" class="pict-accent" />
      <path d="M-6 30 H8" class="pict-line" />
    </g>`,
  approval: (x, y) => `<g class="pict" transform="translate(${x} ${y})">
      <circle cx="0" cy="6" r="21" class="pict-line" />
      <circle cx="0" cy="6" r="16" class="pict-soft" />
      <path d="M-8 6 L-2 12 L9 0" class="pict-accent pict-check" />
      <path d="M-12 24 L-16 38 L-9 34 L-5 40 L-2 27 M12 24 L16 38 L9 34 L5 40 L2 27" class="pict-soft" />
    </g>`,
  recipient: (x, y) => `<g class="pict" transform="translate(${x} ${y})">
      <rect x="-16" y="-18" width="32" height="30" rx="3" class="pict-line" />
      <path d="M-9 -10 H9 M-9 -4 H6 M-9 2 H8 M-9 8 H3" class="pict-soft" />
      <path d="M-32 14 H-14 L-9 22 H9 L14 14 H32 V36 H-32 Z" class="pict-line" />
      <circle cx="26" cy="-10" r="8" class="pict-accent" />
      <path d="M26 -14 V-10 L29 -8" class="pict-accent" />
    </g>`,
};

const BOUNDARY_STEPS = [
  ['vault', 'Private vault', 'Original sources stay with the department that owns them. Other departments cannot open them.'],
  ['facts', 'Proposed facts', 'A contributor types four delivery facts. Nothing is extracted automatically.'],
  ['approval', 'Human approval', 'A different reviewer checks the facts against the source, then approves or rejects.'],
  ['recipient', 'Authorized recipient', 'The named department reads only those facts, until they expire or are revoked.'],
];

export function boundaryArt({ tone = 'light' } = {}) {
  const captionId = nextId('boundary-caption');
  const arrow = nextId('boundary-arrow');
  const arrowAccent = nextId('boundary-arrow-accent');
  const centers = [100, 300, 500, 700];
  const band = `<svg class="art-svg boundary-band" viewBox="0 0 800 104" aria-hidden="true" focusable="false">
      <defs>${arrowMarker(arrow, 'art-arrow')}${arrowMarker(arrowAccent, 'art-arrow-accent')}</defs>
      <path d="M8 96 H592" class="pict-ground" />
      <path d="M608 96 H792" class="pict-ground" />
      <path d="M600 4 V100" class="boundary-wall" />
      ${pictograms.vault(centers[0], 44)}
      <path d="M146 52 H252" class="art-line" marker-end="url(#${arrow})" />
      ${pictograms.facts(centers[1], 40)}
      <path d="M336 52 H462" class="art-line" marker-end="url(#${arrow})" />
      ${pictograms.approval(centers[2], 40)}
      <path d="M534 52 H652" class="art-line-accent" marker-end="url(#${arrowAccent})" />
      ${pictograms.recipient(centers[3], 44)}
    </svg>`;
  const steps = BOUNDARY_STEPS.map(([key, title, text], index) => `<li class="bstep bstep-${key}">
      <svg class="art-svg bstep-pict" viewBox="-40 -26 80 72" aria-hidden="true" focusable="false">${pictograms[key](0, 0)}</svg>
      <div class="bstep-text">
        ${index === 0 ? '<span class="bstep-zone">Owning department</span>' : ''}
        ${index === 3 ? '<span class="bstep-zone">Recipient department</span>' : ''}
        <strong><span class="bstep-num" aria-hidden="true">${index + 1}</span>${esc(title)}</strong>
        <span class="bstep-desc">${esc(text)}</span>
      </div>
    </li>`).join('');
  return `<figure class="boundary-figure boundary-${tone === 'dark' ? 'dark' : 'light'}" aria-labelledby="${captionId}">
    <div class="bzones" aria-hidden="true"><span>Owning department</span><span>Recipient department</span></div>
    ${band}
    <ol class="bsteps">${steps}</ol>
    <figcaption id="${captionId}" class="art-caption">Illustration of the sharing boundary. It explains the process and does not show records from any vault.</figcaption>
  </figure>`;
}

/* ---------------------------------------------------------------------------
 * Knowledge map: the identity's own sources and their recorded dependency links,
 * drawn dependency -> dependent. Never Radar matches, releases or packages.
 * ------------------------------------------------------------------------- */
export const MAX_MAP_NODES = 24;

export function buildKnowledgeMapModel(state = {}) {
  const sources = Array.isArray(state?.sources) ? state.sources : [];
  const byId = new Map(sources.map((entry) => [entry.id, entry]));
  const allEdges = [];
  const linkedIds = new Set();
  for (const item of sources) {
    for (const depId of new Set(item.dependencies ?? [])) {
      if (!byId.has(depId) || depId === item.id) continue;
      allEdges.push({ from: depId, to: item.id });
      linkedIds.add(depId);
      linkedIds.add(item.id);
    }
  }
  const pendingChanges = (state?.changes ?? []).filter((entry) => entry.status === 'review required');
  const changedIds = new Set(pendingChanges.map((entry) => entry.sourceId).filter((id) => byId.has(id)));
  const affectedIds = new Set(pendingChanges.flatMap((entry) => (entry.affected ?? []).map((hit) => hit.sourceId)).filter((id) => byId.has(id) && !changedIds.has(id)));
  const pendingEdgeKeys = new Set();
  for (const change of pendingChanges) {
    for (const hit of change.affected ?? []) {
      const path = hit.path ?? [];
      for (let index = 0; index < path.length - 1; index += 1) pendingEdgeKeys.add(`${path[index]}->${path[index + 1]}`);
    }
  }
  // Pending and affected first, then linked, then the rest; stable otherwise.
  const rank = (entry) => (changedIds.has(entry.id) ? 0 : affectedIds.has(entry.id) ? 1 : linkedIds.has(entry.id) ? 2 : 3);
  const ordered = sources.map((entry, index) => ({ entry, index }))
    .sort((left, right) => rank(left.entry) - rank(right.entry) || left.index - right.index)
    .map(({ entry }) => entry);
  const shown = ordered.slice(0, MAX_MAP_NODES);
  const shownIds = new Set(shown.map((entry) => entry.id));
  const edges = allEdges.filter((edge) => shownIds.has(edge.from) && shownIds.has(edge.to));
  const drawnIds = new Set(edges.flatMap((edge) => [edge.from, edge.to]));
  return {
    total: sources.length,
    omitted: sources.length - shown.length,
    shown,
    linked: shown.filter((entry) => drawnIds.has(entry.id)),
    unlinked: shown.filter((entry) => !drawnIds.has(entry.id)),
    edges,
    allEdgeCount: allEdges.length,
    pendingEdgeKeys,
    changedIds,
    affectedIds,
  };
}

const nodeRole = (model, entry) => (model.changedIds.has(entry.id) ? 'changed' : model.affectedIds.has(entry.id) ? 'affected' : 'linked');
const ROLE_TEXT = { changed: 'Changed, awaiting review', affected: 'Affected by pending change', linked: 'Linked record' };
const cap = (value = '') => { const text = String(value ?? ''); return text ? text[0].toUpperCase() + text.slice(1) : ''; };

// Longest-path layering, bounded so cycles terminate.
function layer(nodes, edges, maxColumns = 5) {
  const depth = new Map(nodes.map((entry) => [entry.id, 0]));
  for (let round = 0; round < nodes.length; round += 1) {
    let changed = false;
    for (const { from, to } of edges) {
      const next = Math.min((depth.get(from) ?? 0) + 1, maxColumns - 1);
      if (next > (depth.get(to) ?? 0)) { depth.set(to, next); changed = true; }
    }
    if (!changed) break;
  }
  const columns = [];
  for (const entry of nodes) {
    const column = depth.get(entry.id) ?? 0;
    (columns[column] ??= []).push(entry);
  }
  const compact = columns.filter(Boolean);
  // One barycentre pass keeps dependents near what they depend on.
  const row = new Map();
  compact.forEach((list, index) => {
    if (index) {
      const score = (entry) => {
        const parents = edges.filter((edge) => edge.to === entry.id && row.has(edge.from)).map((edge) => row.get(edge.from));
        return parents.length ? parents.reduce((sum, value) => sum + value, 0) / parents.length : Number.MAX_SAFE_INTEGER;
      };
      list.sort((left, right) => score(left) - score(right));
    }
    list.forEach((entry, position) => row.set(entry.id, position - (list.length - 1) / 2));
  });
  return compact;
}

function nodeGlyph(role, x, y) {
  if (role === 'changed') return `<path d="M${x} ${y - 6} L${x + 6} ${y} L${x} ${y + 6} L${x - 6} ${y} Z" class="glyph-changed" />`;
  if (role === 'affected') return `<circle cx="${x}" cy="${y}" r="5" class="glyph-affected" /><circle cx="${x}" cy="${y}" r="1.6" class="glyph-affected-dot" />`;
  return `<circle cx="${x}" cy="${y}" r="4" class="glyph-linked" />`;
}

function drawGraph({ columns, edges, roleOf, pendingKey, metaOf, nodeW = 196, nodeH = 62, colGap = 44, rowGap = 18, pad = 14, rootId, wrap = 24 }) {
  const maxRows = Math.max(...columns.map((list) => list.length), 1);
  const width = pad * 2 + columns.length * nodeW + (columns.length - 1) * colGap;
  const height = pad * 2 + maxRows * nodeH + (maxRows - 1) * rowGap;
  const coords = new Map();
  columns.forEach((list, column) => {
    const columnHeight = list.length * nodeH + (list.length - 1) * rowGap;
    const top = pad + (height - pad * 2 - columnHeight) / 2;
    list.forEach((entry, index) => coords.set(entry.id, { x: pad + column * (nodeW + colGap), y: Math.round(top + index * (nodeH + rowGap)), entry }));
  });
  const arrow = nextId('graph-arrow');
  const arrowPending = nextId('graph-arrow-pending');
  const edgeSvg = edges.map((edge, index) => {
    const a = coords.get(edge.from);
    const b = coords.get(edge.to);
    if (!a || !b) return '';
    const pending = pendingKey(edge);
    const x1 = a.x + nodeW;
    const y1 = a.y + nodeH / 2;
    const x2 = b.x - 3;
    const y2 = b.y + nodeH / 2;
    const bend = Math.max(22, (x2 - x1) * 0.5);
    const d = x2 > x1
      ? `M${x1} ${y1} C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`
      : `M${a.x + nodeW / 2} ${a.y + nodeH} C${a.x + nodeW / 2} ${a.y + nodeH + 30} ${b.x + nodeW / 2} ${b.y + nodeH + 30} ${b.x + nodeW / 2} ${b.y + nodeH + 3}`;
    return `<path d="${d}" class="${pending ? `edge edge-pending edge-draw edge-delay-${Math.min(index, 5)}` : 'edge'}" marker-end="url(#${pending ? arrowPending : arrow})" />`;
  }).join('');
  const nodeSvg = [...coords.values()].map(({ x, y, entry }) => {
    const role = roleOf(entry);
    const lines = wrapTitle(entry.title, wrap);
    const isRoot = entry.id === rootId;
    const title = lines.map((line, index) => `<tspan x="${x + 30}" y="${y + 21 + index * 15}">${esc(line)}</tspan>`).join('');
    return `<g class="node node-${role}${isRoot ? ' node-root' : ''}">
      <title>${esc(entry.title)}: ${esc(metaOf(entry, role))}</title>
      <rect x="${x}" y="${y}" width="${nodeW}" height="${nodeH}" rx="6" class="node-box" />
      ${nodeGlyph(role, x + 16, y + 17)}
      <text class="node-title">${title}</text>
      <text x="${x + 30}" y="${y + nodeH - 9}" class="node-meta">${esc(metaOf(entry, role))}</text>
    </g>`;
  }).join('');
  return { width, height, defs: `${arrowMarker(arrow, 'edge-arrow')}${arrowMarker(arrowPending, 'edge-arrow-pending')}`, body: `${edgeSvg}${nodeSvg}` };
}

export function knowledgeMapArt(state = {}) {
  const model = buildKnowledgeMapModel(state);
  if (!model.total) return '';
  const shownLine = model.omitted
    ? `Showing ${model.shown.length} of ${model.total} sources; ${model.omitted} omitted, pending and affected records first.`
    : `All ${plural(model.total, 'source')} in this vault are shown.`;
  // Phones show the first few titles; the rest wait behind a toggle (foldToggle in ui.js).
  const phoneChips = 4;
  const titles = (list) => list.map((entry, index) => `<li${index >= phoneChips ? ' class="fold-body"' : ''}>${esc(entry.title)}</li>`).join('');
  const more = (list) => (list.length > phoneChips ? foldToggle(`Show all ${list.length}`, `${list.length} sources not linked`) : '');
  if (!model.edges.length) {
    return `<div class="map map-nolinks fold" data-map="nolinks">
      <p class="map-summary">No dependency links are recorded between ${model.total === 1 ? 'the source' : `these ${plural(model.total, 'source')}`} yet, so there is nothing to draw.</p>
      <p class="map-sub">Link a source to the evidence it relies on when you add it, and Knowledge CI can trace what a change reaches.</p>
      <ul class="map-chips">${titles(model.unlinked)}</ul>
      ${more(model.unlinked)}
      <p class="map-sub${model.unlinked.length > phoneChips ? ' fold-body' : ''}">${esc(shownLine)}</p>
    </div>`;
  }
  const byId = new Map(model.shown.map((entry) => [entry.id, entry]));
  const pendingKey = (edge) => model.pendingEdgeKeys.has(`${edge.from}->${edge.to}`);
  const graph = drawGraph({
    columns: layer(model.linked, model.edges),
    edges: model.edges,
    roleOf: (entry) => nodeRole(model, entry),
    pendingKey,
    metaOf: (entry, role) => (role === 'linked' ? cap(entry.kind) : role === 'changed' ? 'Changed · in review' : 'Affected · in review'),
  });
  const pendingCount = model.changedIds.size;
  const summary = [
    `Knowledge map of ${plural(model.linked.length, 'linked source')}, drawn from dependency to dependent.`,
    pendingCount ? `${plural(pendingCount, 'pending change')} reaches ${plural(model.affectedIds.size, 'record')}.` : 'No pending change.',
    model.unlinked.length ? `${plural(model.unlinked.length, 'source')} not linked.` : '',
    model.omitted ? `${model.omitted} omitted.` : '',
  ].filter(Boolean).join(' ');
  const listRows = model.linked.map((entry) => {
    const role = nodeRole(model, entry);
    const uses = (entry.dependencies ?? []).map((id) => byId.get(id)?.title).filter(Boolean);
    const usedBy = model.edges.filter((edge) => edge.from === entry.id).map((edge) => byId.get(edge.to)?.title).filter(Boolean);
    const detail = [uses.length ? `depends on ${uses.join(', ')}` : 'depends on nothing recorded', usedBy.length ? `used by ${usedBy.join(', ')}` : ''].filter(Boolean).join('; ');
    return `<li class="map-li map-li-${role}"><span class="map-li-mark" aria-hidden="true"></span><span><strong>${esc(entry.title)}</strong> <span class="map-li-role">${esc(role === 'linked' ? cap(entry.kind) : ROLE_TEXT[role])}</span><br><span class="meta">${esc(cap(detail))}</span></span></li>`;
  }).join('');
  return `<div class="map" data-map="graph">
    <div class="map-canvas" role="img" aria-label="${esc(summary)}">
      <svg class="art-svg map-svg" viewBox="0 0 ${graph.width} ${graph.height}" aria-hidden="true" focusable="false">
        <defs>${graph.defs}</defs>
        ${graph.body}
      </svg>
    </div>
    <ul class="map-legend" aria-hidden="true">
      ${pendingCount ? `<li><svg viewBox="-8 -8 16 16" class="legend-glyph">${nodeGlyph('changed', 0, 0)}</svg>Changed</li><li><svg viewBox="-8 -8 16 16" class="legend-glyph">${nodeGlyph('affected', 0, 0)}</svg>Affected</li>` : ''}
      <li><svg viewBox="-8 -8 16 16" class="legend-glyph">${nodeGlyph('linked', 0, 0)}</svg>Linked</li>
      <li><svg viewBox="0 0 28 10" class="legend-edge"><path d="M2 5 H24" class="edge" /></svg>Depends on → used by</li>
    </ul>
    <div class="map-list">
      <p class="map-list-head">${esc(plural(model.linked.length, 'linked record'))}, dependency first</p>
      <ul>${listRows}</ul>
    </div>
    ${model.unlinked.length ? `<div class="map-unlinked fold"><p class="map-sub">Not linked to anything (${model.unlinked.length}):</p><ul class="map-chips">${titles(model.unlinked)}</ul>${more(model.unlinked)}</div>` : ''}
    <p class="map-sub map-count">${esc(shownLine)}</p>
  </div>`;
}

/* ---------------------------------------------------------------------------
 * Knowledge CI lineage: the changed source, then every affected record along
 * its recorded shortest path. Titles only: no quoted evidence, no versions.
 * ------------------------------------------------------------------------- */
export function lineageModel(change, getSource) {
  const root = getSource(change?.sourceId);
  const affected = change?.affected ?? [];
  if (!root || !affected.length) return null;
  const nodes = new Map([[root.id, { id: root.id, title: root.title, kind: root.kind, hop: 0 }]]);
  const edges = new Map();
  for (const hit of affected) {
    const path = hit.path ?? [];
    path.forEach((id, index) => {
      if (!nodes.has(id) || nodes.get(id).hop > index) {
        const record = getSource(id);
        nodes.set(id, { id, title: record?.title ?? 'Unavailable record', kind: record?.kind ?? 'record', hop: index });
      }
      if (index) edges.set(`${path[index - 1]}->${id}`, { from: path[index - 1], to: id });
    });
  }
  const statusOf = new Map(affected.map((hit) => [hit.sourceId, hit.status]));
  return { root, nodes: [...nodes.values()], edges: [...edges.values()], statusOf };
}

const hopText = (hop) => (hop === 0 ? 'Changed source' : hop === 1 ? 'Direct link' : `${hop} links away`);

export function lineageArt(change, getSource) {
  const model = lineageModel(change, getSource);
  if (!model) return '';
  const pending = change.status === 'review required';
  const rejected = change.status === 'rejected';
  const meta = (node) => {
    if (node.hop === 0) return pending ? 'Changed · proposed' : rejected ? 'Change rejected' : 'Changed · approved';
    const statusValue = model.statusOf.get(node.id);
    if (rejected || !statusValue) return hopText(node.hop);
    return `${hopText(node.hop)} · ${cap(statusValue)}`;
  };
  const roleOf = (node) => (node.hop === 0 ? 'changed' : pending ? 'affected' : 'linked');
  const columns = [];
  for (const node of model.nodes) (columns[node.hop] ??= []).push(node);
  const graph = drawGraph({
    columns: columns.filter(Boolean),
    edges: model.edges,
    roleOf,
    pendingKey: () => pending,
    metaOf: (node) => meta(node),
    nodeW: 212,
    nodeH: 64,
    colGap: 60,
    wrap: 25,
    rootId: model.root.id,
  });

  // Narrow variant: one record per row, indented by hop, with elbows along the
  // recorded paths. Same data, drawn top to bottom.
  const order = [...model.nodes].sort((left, right) => left.hop - right.hop);
  const rowH = 66;
  const rowGap = 12;
  const indent = 18;
  const narrowW = 310;
  const positions = new Map(order.map((node, index) => [node.id, { x: 6 + Math.min(node.hop, 4) * indent, y: 6 + index * (rowH + rowGap), node }]));
  const narrowH = 12 + order.length * rowH + (order.length - 1) * rowGap;
  const arrowN = nextId('lineage-n-arrow');
  const narrowEdges = model.edges.map((edge, index) => {
    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    if (!a || !b) return '';
    const x = a.x + 10;
    return `<path d="M${x} ${a.y + rowH} V${b.y + rowH / 2} H${b.x - 3}" class="edge${pending ? ` edge-pending edge-draw edge-delay-${Math.min(index, 5)}` : ''}" marker-end="url(#${arrowN})" />`;
  }).join('');
  const narrowNodes = [...positions.values()].map(({ x, y, node }) => {
    const role = roleOf(node);
    const w = narrowW - 6 - x;
    const lines = wrapTitle(node.title, Math.floor((w - 40) / 7.6));
    const title = lines.map((line, index) => `<tspan x="${x + 30}" y="${y + 22 + index * 15}">${esc(line)}</tspan>`).join('');
    return `<g class="node node-${role}${node.hop === 0 ? ' node-root' : ''}">
      <rect x="${x}" y="${y}" width="${w}" height="${rowH}" rx="6" class="node-box" />
      ${nodeGlyph(role, x + 16, y + 18)}
      <text class="node-title">${title}</text>
      <text x="${x + 30}" y="${y + rowH - 10}" class="node-meta">${esc(meta(node))}</text>
    </g>`;
  }).join('');

  const affectedNodes = model.nodes.filter((node) => node.hop > 0);
  const label = `${model.root.title} changed. ${pending ? 'Records that need review' : 'Records reached'}: ${affectedNodes.map((node) => `${node.title} (${hopText(node.hop).toLowerCase()})`).join('; ')}.`;
  return `<figure class="lineage" aria-label="Change-to-impact lineage">
    <div class="lineage-canvas" role="img" aria-label="${esc(label)}">
      <svg class="art-svg lineage-wide" viewBox="0 0 ${graph.width} ${graph.height}" aria-hidden="true" focusable="false">
        <defs>${graph.defs}</defs>${graph.body}
      </svg>
      <svg class="art-svg lineage-narrow" viewBox="0 0 ${narrowW} ${narrowH}" aria-hidden="true" focusable="false">
        <defs>${arrowMarker(arrowN, pending ? 'edge-arrow-pending' : 'edge-arrow')}</defs>${narrowEdges}${narrowNodes}
      </svg>
    </div>
    <figcaption class="art-caption">Drawn from the dependency links people recorded: one shortest path to each affected record. Anything that relies on this source without a recorded link is not listed.${pending ? ' Highlighted paths are waiting for review.' : ''}</figcaption>
  </figure>`;
}

/* ---------------------------------------------------------------------------
 * Word-level change marking for paired before/after sentences.
 * ------------------------------------------------------------------------- */
function lcsMask(left, right) {
  const rows = left.length + 1;
  const cols = right.length + 1;
  const table = Array.from({ length: rows }, () => new Uint16Array(cols));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const keepLeft = new Array(left.length).fill(false);
  const keepRight = new Array(right.length).fill(false);
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) { keepLeft[i] = keepRight[j] = true; i += 1; j += 1; }
    else if (table[i + 1][j] >= table[i][j + 1]) i += 1;
    else j += 1;
  }
  return [keepLeft, keepRight];
}

const markTokens = (tokens, keep, tag) => {
  let wordIndex = 0;
  return tokens.map((token) => {
    if (/^\s+$/.test(token) || !token) return esc(token);
    const kept = keep[wordIndex];
    wordIndex += 1;
    return kept ? esc(token) : `<${tag} class="word-${tag === 'del' ? 'out' : 'in'}">${esc(token)}</${tag}>`;
  }).join('');
};

// Returns [beforeHtml, afterHtml]. Sentences that share fewer than a third of
// their words are treated as replaced and left unmarked.
export function markChangedWords(before = '', after = '') {
  const leftTokens = String(before).split(/(\s+)/);
  const rightTokens = String(after).split(/(\s+)/);
  const words = (tokens) => tokens.filter((token) => token && !/^\s+$/.test(token)).map((token) => token.toLowerCase());
  const leftWords = words(leftTokens);
  const rightWords = words(rightTokens);
  if (leftWords.length > 400 || rightWords.length > 400) return [esc(before), esc(after)];
  const [keepLeft, keepRight] = lcsMask(leftWords, rightWords);
  const shared = keepLeft.filter(Boolean).length;
  if (shared * 3 < Math.max(leftWords.length, rightWords.length)) return [esc(before), esc(after)];
  return [markTokens(leftTokens, keepLeft, 'del'), markTokens(rightTokens, keepRight, 'ins')];
}

// Only the changed words of a new version, with one unchanged word either side,
// for the Briefing stream. Returns an HTML snippet (escaped) or '' when the two
// texts share too little to align, or nothing changed.
export function changedWordSnippet(before = '', after = '', { context = 1, hunks = 2 } = {}) {
  const left = String(before).split(/\s+/).filter(Boolean);
  const right = String(after).split(/\s+/).filter(Boolean);
  if (!left.length || !right.length || left.length > 400 || right.length > 400) return '';
  const [keepLeft, keepRight] = lcsMask(left.map((word) => word.toLowerCase()), right.map((word) => word.toLowerCase()));
  const shared = keepLeft.filter(Boolean).length;
  if (shared * 3 < Math.max(left.length, right.length)) return '';
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && !keepLeft[i]) ops.push(['del', left[i++]]);
    else if (j < right.length && !keepRight[j]) ops.push(['ins', right[j++]]);
    else { ops.push(['same', right[j]]); i += 1; j += 1; }
  }
  const changed = ops.map(([kind], index) => (kind === 'same' ? -1 : index)).filter((index) => index >= 0);
  if (!changed.length) return '';
  const show = new Set();
  for (const index of changed) for (let k = index - context; k <= index + context; k += 1) if (k >= 0 && k < ops.length) show.add(k);
  const parts = [];
  let open = 0;
  let last = -2;
  for (const index of [...show].sort((a, b) => a - b)) {
    if (index !== last + 1) {
      if (open >= hunks) break;
      if (open) parts.push('<span class="snip-gap">…</span>');
      open += 1;
    }
    const [kind, word] = ops[index];
    parts.push(kind === 'del' ? `<del class="word-out">${esc(word)}</del>` : kind === 'ins' ? `<ins class="word-in">${esc(word)}</ins>` : `<span>${esc(word)}</span>`);
    last = index;
  }
  return parts.join(' ');
}
