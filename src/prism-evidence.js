import { activeVersion, empty, findEvidence } from './domain.js';
import { prismPurpose } from './prism-store.js';

export const components = Object.freeze(['BRACKET-12', 'PUMP-7', 'VALVE-4']);

function packageText({ fields }) {
  return `Approved delivery schedule for ${fields.component}: delay ${fields.delayDays} days, schedule impact ${fields.scheduleImpact}, mitigation ${fields.mitigation}.`;
}

export function releasedEvidence(packages, query) {
  const scope = empty();
  const requestedComponents = new Set(query.toUpperCase().match(/\b[A-Z][A-Z0-9]*-\d+\b/g) ?? []);
  const relevantPackages = requestedComponents.size
    ? packages.filter(({ fields }) => requestedComponents.has(fields.component)) : packages;
  scope.sources = relevantPackages.map((item) => ({
    id: item.id, title: `Approved delivery package · ${item.originDepartment}`, kind: 'report', status: 'active',
    current: item.id, versions: [{ id: item.id, text: packageText(item), number: 1 }],
  }));
  // This purpose has a narrow vocabulary. Other questions belong in the private vault.
  const packageTopic = /\b(delivery|delay(?:s|ed)?|schedule|mitigation|arrival|arrive|shipment)\b/i;
  const privateTopic = /\b(pric(?:e|es|ing)|costs?|contract|supplier|negotiat\w*|terms|discount|pay\w*)\b/i;
  if (!packageTopic.test(query) || privateTopic.test(query)) return [];
  return findEvidence(scope, query).map((item) => ({ ...item, scope: 'released', purpose: prismPurpose }));
}

export function releasedDiscoveries(vault, packages) {
  return packages.flatMap((item) => {
    if (item.fields.delayDays < 1 || item.fields.scheduleImpact === 'none') return [];
    const component = new RegExp(`(?:^|[^A-Za-z0-9_-])${item.fields.component}(?:$|[^A-Za-z0-9_-])`, 'i');
    const historical = vault.sources.filter((source) => source.kind === 'incident'
      && ['active', 'confirmed valid', 'updated'].includes(source.status));
    const passage = findEvidence({ ...vault, sources: historical }, 'delivery schedule delay shipment', { limit: 10 })
      .find((candidate) => component.test(candidate.quote) && /\b(delivery|shipment|arrival|lead time)\b/i.test(candidate.quote)
        && /\b(delay(?:s|ed)?|late|missed|disrupt\w*)\b/i.test(candidate.quote)
        && !/\b(?:no|without)\s+(?:a\s+)?(?:delivery\s+|shipment\s+)?(?:delay|disruption)\b|\b(?:not|never)\s+(?:delayed|late)\b/i.test(candidate.quote));
    if (!passage) return [];
    const historicalSource = historical.find((source) => source.id === passage.sourceId);
    return [{
      packageId: item.id, purpose: item.purpose, originDepartment: item.originDepartment, component: item.fields.component,
      historical: { sourceId: passage.sourceId, versionId: activeVersion(historicalSource).id, title: passage.title, quote: passage.quote },
      why: 'The package and your department’s incident identify the same component and a delivery disruption.',
      difference: 'The new package provides schedule impact. Check the historical source separately before reusing its response.',
    }];
  }).slice(0, 10);
}
