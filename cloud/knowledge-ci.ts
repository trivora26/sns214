import { demo, demoChangeText, demoReviewer, findEvidence, getSource, ingest } from '../src/domain.js';

export default {
  fetch(request: Request): Response {
    const url = new URL(request.url);
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
    if (!['/', '/preview'].includes(url.pathname) && !url.pathname.endsWith('/knowledgeci')) {
      return new Response('Unknown endpoint', { status: 404 });
    }
    const state = demo();
    const policy = state.sources.find((source) => source.title === 'Production retry policy');
    const { change } = ingest(state, demoReviewer, { sourceId: policy.id, text: demoChangeText, origin: 'Synthetic demo fixture' });
    return Response.json({
      service: 'Neural Nexus Knowledge CI',
      dataset: 'Synthetic retry-policy demonstration',
      policy: policy.title,
      status: change.status,
      changedEvidence: change.delta,
      affected: change.affected.map((hit) => ({
        record: getSource(state, hit.sourceId).title,
        path: hit.path.map((id) => getSource(state, id).title),
        status: hit.status,
      })),
      currentEvidence: findEvidence(state, 'production retry limit', { limit: 1 })[0].quote,
    }, { headers: { 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' } });
  },
};
