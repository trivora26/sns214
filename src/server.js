import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { extname, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { demo, demoChangeText, demoContributor, demoReviewer, feedback, findEvidence, getSource, ingest, kinds, Problem, review, versionStatus } from './domain.js';
import { defaultStore } from './store.js';
import { answer, modelConfig } from './model.js';
import { departments, proposeDisclosure, reviewDisclosure, revokeDisclosure } from './prism.js';
import { createPrismStore, prismPurpose } from './prism-store.js';
import { components, releasedDiscoveries, releasedEvidence } from './prism-evidence.js';
import { createDemoLogin } from './demo-login.js';
import { adaptionConfig, explainWithAdaption } from './adaption.js';
import { courtRoutes } from './court/http.js';
import { createCourtRouter } from './court/router.js';
import { createCourtStore } from './court/store.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5_000_000, files: 1, fields: 12, fieldSize: 60_000 } });
const digest = (value) => createHash('sha256').update(value).digest('hex');
const equal = (left, right) => timingSafeEqual(Buffer.from(digest(left), 'hex'), Buffer.from(digest(right), 'hex'));
export const demoSessionSeconds = 86_400;
const sessionPattern = /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.([1-9]\d{9})\.([A-Za-z0-9_-]{43})$/;

async function extract(req) {
  let metadata;
  try {
    metadata = req.file ? JSON.parse(req.body.metadata ?? '{}') : req.body;
  } catch {
    throw new Problem(400, 'Upload metadata is invalid.');
  }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Problem(400, 'Upload metadata is invalid.');
  if (!req.file) return metadata;
  const { originalname, buffer } = req.file;
  let text;
  try {
    switch (extname(originalname).toLowerCase()) {
      case '.txt':
      case '.md':
        text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
        break;
      case '.docx': {
        const { default: mammoth } = await import('mammoth');
        text = (await mammoth.extractRawText({ buffer })).value;
        break;
      }
      case '.pdf': {
        const { getDocumentProxy, extractText } = await import('unpdf');
        const document = await getDocumentProxy(new Uint8Array(buffer));
        try {
          if (document.numPages > 100) throw new Problem(413, 'PDFs are limited to 100 pages.');
          const result = await extractText(document);
          text = result.text.join('\n\n');
        } finally {
          await document.loadingTask.destroy();
        }
        break;
      }
      default:
        throw new Problem(415, 'Use a TXT, Markdown, DOCX or PDF file.');
    }
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(422, 'The file could not be read. Check the format or paste its text.');
  }
  if (!text?.trim()) throw new Problem(422, 'No selectable text was extracted. Use a text-based document or paste OCR output.');
  // Extractors can emit characters that durable storage rejects.
  return { ...metadata, text: text.replaceAll('\0', '').toWellFormed(), origin: originalname.slice(0, 180).toWellFormed() };
}

// Evidence for a Knowledge CI explanation: the changed passages plus the pinned
// text of at most two affected records, all read from the caller's own vault.
function changeEvidence(state, change) {
  const source = getSource(state, change.sourceId);
  const before = source?.versions.find((entry) => entry.id === change.base);
  const after = source?.versions.find((entry) => entry.id === change.proposed);
  if (!source || !before || !after) return undefined;
  const evidence = [];
  const add = (title, quote, sourceId, versionId, start, end, generated) => {
    if (evidence.length >= 6 || typeof quote !== 'string' || !quote.trim()) return;
    evidence.push({ id: evidence.length + 1, title, quote: quote.slice(0, 560), sourceId, versionId, ...(generated && { generated }),
      ...(Number.isInteger(start) && Number.isInteger(end) && { start, end }) });
  };
  for (const passage of (change.delta?.removed ?? []).slice(0, 2)) {
    add(`${source.title} · previous version`, passage.quote, source.id, before.id, passage.start, passage.end);
  }
  for (const passage of (change.delta?.added ?? []).slice(0, 2)) {
    add(`${source.title} · proposed version`, passage.quote, source.id, after.id, passage.start, passage.end);
  }
  for (const hit of (change.affected ?? []).slice(0, 2)) {
    const target = getSource(state, hit.sourceId);
    const pinned = target?.versions.find((entry) => entry.id === hit.base);
    if (!target || !pinned) continue;
    // Send the one passage closest to the change, not the whole record.
    const changed = [...(change.delta?.removed ?? []), ...(change.delta?.added ?? [])].map((passage) => passage.quote).join(' ');
    const [closest] = findEvidence({ ...state, sources: [{ ...target, current: pinned.id, versions: [pinned] }] },
      changed, { baseline: true, history: true, limit: 1 });
    if (closest) add(`${target.title} · affected record`, closest.quote, target.id, pinned.id, closest.start, closest.end, target.generated);
  }
  return { title: source.title, evidence };
}

export function createApp(env = process.env, store, options = {}) {
  const app = express();
  const request = typeof options.fetch === 'function' ? options.fetch : fetch;
  const isDemo = env.DEMO_MODE !== 'false';
  const cloud = env.CLOUD_DEMO === 'true';
  const secure = env.NODE_ENV === 'production' || cloud;
  const prism = env.PRISM_MODE === 'true';
  if (prism && (isDemo || cloud || !env.PRISM_DATABASE_URL)) throw new Error('PRISM requires a private runtime and PRISM_DATABASE_URL.');
  store ??= prism ? createPrismStore(env.PRISM_DATABASE_URL) : defaultStore(env);
  if (env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  if (cloud && !isDemo) throw new Error('The hosted deployment serves only the synthetic demo.');
  if (secure && isDemo && env.DATABASE_URL) throw new Error('Use a separate store for public synthetic demos.');
  if (secure && isDemo && !env.DEMO_SESSION_SECRET) throw new Error('Set DEMO_SESSION_SECRET for a public demo.');
  // Every instance sharing a demo database must verify the same cookies.
  if (isDemo && (cloud || env.DEMO_DATABASE_URL) && !(env.DEMO_SESSION_SECRET?.length >= 32)) {
    throw new Error('A durable demo requires a DEMO_SESSION_SECRET of at least 32 characters.');
  }
  const key = env.DEMO_SESSION_SECRET || randomBytes(32).toString('hex');
  const demoLogin = env.PRISM_DEMO_LOGIN === 'true' ? createDemoLogin(env, store, { secure }) : undefined;
  // Adaption is disabled by default. It is opt-in through environment variables
  // and only reachable in the synthetic demo-login preview when the operator
  // asserts synthetic-only use. Token accounts never call a model.
  const adaption = adaptionConfig(env);
  const adaptionEnabled = Boolean(adaption) && Boolean(demoLogin)
    && env.ADAPTION_ENABLED === 'true' && env.ADAPTION_SYNTHETIC_ONLY === 'true';
  // Demo login is open to anyone who reaches the URL, so model calls are capped.
  // The counts live in this process: they are not a spending limit at the provider.
  const rawHourly = env.ADAPTION_HOURLY_LIMIT?.trim();
  const parsedHourly = rawHourly ? Number(rawHourly) : 60;
  const hourlyCalls = Number.isFinite(parsedHourly) && parsedHourly >= 0 ? parsedHourly : 60;
  let recentCalls = [];
  let activeCalls = 0;
  function reserveAdaption() {
    const now = Date.now();
    recentCalls = recentCalls.filter((time) => now - time < 3_600_000);
    if (!(recentCalls.length < hourlyCalls)) return 'hosted_limit';
    if (activeCalls >= 3) return 'hosted_busy';
    recentCalls.push(now);
    activeCalls += 1;
    return () => { activeCalls -= 1; };
  }
  async function generate(req, res, question, evidence) {
    const release = reserveAdaption();
    if (typeof release !== 'function') {
      return { status: 'unavailable', reason: 'rate_limit', provider: 'Adaption', model: adaption.model, latencyMs: 0 };
    }
    const closed = new AbortController();
    const abort = () => closed.abort();
    res.once('close', abort);
    try {
      const generated = await explainWithAdaption({ question, evidence, config: adaption, request, signal: closed.signal });
      // The call can take many seconds. Do not answer a session that ended meanwhile.
      if (!await store.session(req.actor.workspace, req.session)) throw new Problem(401, 'Your session ended. Choose an identity to continue.');
      return generated;
    } finally {
      release();
      res.off('close', abort);
    }
  }
  const configured = JSON.parse(env.NEXUS_ACCOUNTS || '[]');
  const roles = prism ? ['reviewer', 'contributor', 'reader'] : ['reviewer', 'contributor'];
  if (!isDemo && !demoLogin && (!(prism ? env.PRISM_DATABASE_URL : env.DATABASE_URL) || !Array.isArray(configured)
    || !configured.length || configured.some((actor) => !actor || typeof actor.id !== 'string'
      || !actor.id.trim() || actor.id.length > 100 || !/^[a-zA-Z0-9_-]{1,80}$/.test(actor.workspace || '')
      || !/^[a-f0-9]{64}$/.test(actor.tokenHash || '') || !roles.includes(actor.role)
      || (prism && !departments.includes(actor.department))))) {
    throw new Error('Private mode requires Postgres and valid NEXUS_ACCOUNTS.');
  }
  if (prism && (new Set(configured.map((actor) => actor.tokenHash)).size !== configured.length
    || new Set(configured.map((actor) => JSON.stringify([actor.workspace, actor.department, actor.id]))).size !== configured.length)) {
    throw new Error('PRISM accounts require distinct tokens and departmental identities.');
  }
  // Departmental source content stays inside the runtime.
  const model = prism ? undefined : modelConfig(env);
  const sessionSeconds = Number(env.DEMO_SESSION_TTL_SECONDS ?? demoSessionSeconds);
  if (isDemo && (!Number.isInteger(sessionSeconds) || sessionSeconds < 1 || sessionSeconds > demoSessionSeconds)) {
    throw new Error('DEMO_SESSION_TTL_SECONDS must be an integer between 1 and 86400.');
  }
  const sign = (value) => createHmac('sha256', key).update('neural-nexus:demo:v1:' + value).digest('base64url');
  const cookieName = secure ? '__Host-nexus_demo' : 'nexus_demo';
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure, path: '/' };

  // uuid.expiryEpochSeconds.hmac with a fixed lifetime that is never extended.
  function demoSession(req, res) {
    const prefix = `${cookieName}=`;
    const value = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
    const [, id, expiry, signature] = value?.match(sessionPattern) ?? [];
    const now = Math.floor(Date.now() / 1000);
    if (id && equal(signature, sign(`${id}.${expiry}`)) && Number(expiry) > now && Number(expiry) <= now + demoSessionSeconds) {
      return { id, expiresAt: Number(expiry) };
    }
    const session = { id: randomUUID(), expiresAt: now + sessionSeconds };
    const token = `${session.id}.${session.expiresAt}`;
    res.cookie(cookieName, `${token}.${sign(token)}`, { ...cookieOptions, maxAge: sessionSeconds * 1000 });
    return session;
  }

  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: {
    'script-src': ["'self'"], 'style-src': ["'self'"], 'img-src': ["'self'", 'data:'], 'upgrade-insecure-requests': secure ? [] : null,
  } } }));
  app.get('/health', async (_req, res) => {
    try {
      await store.check();
      res.json({ status: 'ok', storage: store.kind });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const apiLimit = (limitOptions) => rateLimit({
    windowMs: 60_000, standardHeaders: 'draft-8', legacyHeaders: false,
    ...(demoLogin && { validate: { xForwardedForHeader: false } }), ...limitOptions,
  });
  if (demoLogin) {
    // Give each verified demo session cookie its own budget while keeping unverified
    // requests and aggregate traffic under bounded shared ceilings.
    app.use('/api',
      apiLimit({ limit: 150, skip: (req) => !demoLogin.cookieSession(req), keyGenerator: (req) => demoLogin.cookieSession(req) }),
      apiLimit({ limit: 150, skip: (req) => Boolean(demoLogin.cookieSession(req)) }),
      apiLimit({ limit: 1500 }));
  } else if (env.CLOUD_DEMO !== 'true') {
    app.use('/api', apiLimit({ limit: 150 }));
  }
  app.use('/api', express.json({ limit: '72kb' }), (req, _res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) && req.get('X-Nexus-Request') !== '1') return next(new Problem(403, 'Use the application to submit this request.'));
    return next();
  });
  demoLogin?.mount(app);
  app.use('/api', async (req, res, next) => {
    if (demoLogin) {
      await demoLogin.authenticate(req);
    } else if (isDemo) {
      const session = demoSession(req, res);
      req.actor = { ...demoReviewer, workspace: session.id };
      req.expiresAt = session.expiresAt;
    } else {
      const token = req.get('Authorization')?.match(/^Bearer (.{32,256})$/)?.[1];
      req.actor = token && configured.find((actor) => equal(actor.tokenHash, digest(token)));
      if (!req.actor) return next(new Problem(401, 'Enter a valid workspace access token.'));
    }
    return next();
  });

  const workspaceLimit = (limit) => rateLimit({
    windowMs: 60_000, limit, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: (req) => prism ? `${req.actor.workspace}/${req.actor.department}` : req.actor.workspace,
  });
  const court = prism && env.COURT_ENABLED === 'true';
  if (court) {
    const courtStore = createCourtStore(env.PRISM_DATABASE_URL);
    const limit = (value, fallback) => Number.isSafeInteger(Number(value ?? '')) && String(value ?? '').trim() ? Number(value) : fallback;
    // Like Adaption, a hosted Court model needs the synthetic demo login and an explicit switch.
    const groq = demoLogin && env.COURT_GROQ_ENABLED === 'true' && env.ADAPTION_SYNTHETIC_ONLY === 'true' && env.GROQ_API_KEY?.trim()
      ? { key: env.GROQ_API_KEY.trim() } : undefined;
    app.use('/api/court', workspaceLimit(120), courtRoutes({
      store: courtStore,
      limits: { dailyLimit: limit(env.COURT_DAILY_LIMIT, 600), stepMs: Math.min(limit(env.COURT_STEP_SECONDS, 100), 480) * 1000 },
      router: createCourtRouter({ env, request, groq, adaption: adaptionEnabled ? adaption : undefined,
        allowOllama: !secure, reserveHosted: reserveAdaption }),
      // Inside a Court write the check reads the session in the same transaction as the record it guards.
      verifySession: demoLogin && (async (req, client) => {
        const live = client
          ? (await client.query('SELECT 1 FROM neural_nexus_prism.sessions WHERE id = $1 AND expires_at > statement_timestamp()', [req.session])).rowCount > 0
          : await store.session(req.actor.workspace, req.session);
        if (!live) throw new Problem(401, 'Your session ended. Choose an identity to continue.');
      }),
    }));
  }

  if (env.CLOUD_DEMO === 'true') app.use('/api', workspaceLimit(150));
  // Demo workspaces are persisted on first access, so IDs are stable everywhere.
  const withState = (req, fn, write = false) => {
    if (prism && write && req.actor.role === 'reader') throw new Problem(403, 'This account has read-only access.');
    return store.run(prism ? req.actor : req.actor.workspace, fn,
      { write, ...(isDemo && { seed: demo, persist: true, expiresAt: req.expiresAt }) });
  };
  function requirePrism() {
    if (!prism) throw new Problem(404, 'API route does not exist.');
  }
  function packagePurpose(value) {
    if (value !== prismPurpose) throw new Problem(400, 'Select the delivery-planning purpose.');
    return value;
  }
  // Demo visitors review as one synthetic identity and propose as another.
  const proposer = (req) => isDemo ? { ...demoContributor, workspace: req.actor.workspace } : req.actor;
  app.get('/api/state', async (req, res) => {
    const { disclosures, ...state } = await withState(req, (workspace) => workspace);
    res.json({ ...state, ...(prism && { prism: true, department: req.actor.department }), ...(court && { court: { available: true } }), ...(demoLogin && { session: req.session, identityTitle: req.actor.title }), demo: isDemo, storage: store.kind, role: req.actor.role, actor: req.actor.id, kinds, model: model?.name ?? null, ...(adaptionEnabled && { adaption: { available: true, model: adaption.model } }) });
  });
  app.get('/api/prism', async (req, res) => {
    requirePrism();
    packagePurpose(req.query.purpose);
    const view = await store.run(req.actor, (vault, incoming) => ({
      sources: vault.sources.map(({ id, title }) => ({ id, title })),
      outgoing: vault.disclosures ?? [], incoming, departments, components,
      discoveries: releasedDiscoveries(vault, incoming),
    }), { includeReleased: true });
    res.json(view);
  });
  app.get('/api/prism/packages/:id', async (req, res) => {
    requirePrism();
    const purpose = packagePurpose(req.query.purpose);
    const missing = () => new Problem(404, 'Package does not exist.');
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(req.params.id)) throw missing();
    const [item] = await store.released(req.actor, purpose, req.params.id);
    if (!item) throw missing();
    res.json(item);
  });
  app.post('/api/prism/disclosures', async (req, res) => {
    requirePrism();
    if (!components.includes(req.body?.fields?.component)) throw new Problem(400, 'Select a component from the approved catalog.');
    res.status(201).json(await withState(req, (vault) => proposeDisclosure(vault, req.actor, req.body), true));
  });
  app.post('/api/prism/disclosures/:id/review', async (req, res) => {
    requirePrism();
    res.json(await withState(req, (vault) => reviewDisclosure(vault, req.actor, req.params.id, req.body), true));
  });
  app.post('/api/prism/disclosures/:id/revoke', async (req, res) => {
    requirePrism();
    res.json(await withState(req, (vault) => revokeDisclosure(vault, req.actor, req.params.id), true));
  });
  app.post('/api/ingest', upload.single('file'), async (req, res) => {
    const input = await extract(req);
    res.json(await withState(req, (state) => ingest(state, proposer(req), input), true));
  });
  app.post('/api/demo/propose', async (req, res) => {
    if (!isDemo) throw new Problem(404, 'Demo is disabled.');
    res.json(await withState(req, (state) => {
      const source = state.sources.find((entry) => entry.kind === 'policy' && entry.title === 'Production retry policy' && entry.project === 'Platform');
      if (!source) throw new Problem(404, 'Demo policy is unavailable.');
      return ingest(state, proposer(req), { sourceId: source.id, text: demoChangeText, origin: 'Synthetic demo fixture' });
    }, true));
  });
  app.post('/api/demo/reset', async (req, res) => {
    if (!isDemo) throw new Problem(404, 'Demo is disabled.');
    await withState(req, (state) => Object.assign(state, demo()), true);
    res.json({ reset: true });
  });
  app.post('/api/changes/:id/review', async (req, res) => {
    if (!req.body || typeof req.body !== 'object') throw new Problem(400, 'Enter a review.');
    res.json(await withState(req, (state) => review(state, req.actor, req.params.id, req.body), true));
  });
  app.post('/api/discoveries/:id/feedback', async (req, res) => {
    res.json(await withState(req, (state) => feedback(state, req.actor, req.params.id, req.body?.value), true));
  });
  app.get('/api/sources/:id/versions/:version', async (req, res) => {
    const result = await withState(req, (state) => {
      const source = getSource(state, req.params.id);
      const version = source?.versions.find(({ id }) => id === req.params.version);
      return version && { title: source.title, version, status: versionStatus(state, source, version) };
    });
    if (!result) throw new Problem(404, 'Source version does not exist.');
    res.json(result);
  });
  app.post('/api/ask', workspaceLimit(20), async (req, res) => {
    const { query, followup = '', history = false, useModel = false } = req.body ?? {};
    if (typeof query !== 'string' || !query.trim() || query.length > 1000 || typeof followup !== 'string' || followup.length > 1000) {
      throw new Problem(400, 'Enter a question of up to 1,000 characters.');
    }
    const explain = async (text, evidence, base, stillReadable = async () => true) => {
      if (!adaptionEnabled || useModel !== true || !evidence.length) return res.json(base);
      const generated = await generate(req, res, text, evidence);
      if (!await stillReadable()) {
        return res.json({ mode: 'abstained', citations: [], answer: 'An approved package became unavailable while this was being answered. Search again.' });
      }
      return res.json({ ...base, citations: evidence, adaption: generated });
    };
    if (prism && req.body.purpose != null) {
      const packages = await store.released(req.actor, packagePurpose(req.body.purpose));
      const evidence = releasedEvidence(packages, query);
      // A package revoked or expired during the model call must not be returned.
      return explain(query, evidence, await answer(query, evidence), async () => {
        const current = new Set((await store.released(req.actor, req.body.purpose)).map((item) => item.id));
        return evidence.every((entry) => current.has(entry.sourceId));
      });
    }
    const evidence = await withState(req, (state) => findEvidence(state, query, { followup, history: history === true, includeRejected: !prism }));
    const text = followup ? `Previous question: ${followup}\nCurrent question: ${query}` : query;
    return explain(text, evidence, await answer(text, evidence, useModel === true ? model : undefined));
  });
  app.post('/api/changes/:id/explain', workspaceLimit(10), async (req, res) => {
    requirePrism();
    if (!adaptionEnabled) throw new Problem(404, 'API route does not exist.');
    const detail = await withState(req, (state) => {
      const change = state.changes.find((entry) => entry.id === req.params.id);
      const built = change && changeEvidence(state, change);
      if (!built) throw new Problem(404, 'Memory PR does not exist.');
      return built;
    });
    if (!detail.evidence.length) {
      return res.json({ citations: [], adaption: { status: 'abstained', provider: 'Adaption', model: adaption.model, latencyMs: 0,
        uncertainty: 'No changed passages or affected records were available.' } });
    }
    const generated = await generate(req, res, `Explain the impact of the change to ${detail.title}.`, detail.evidence);
    res.json({ citations: detail.evidence, adaption: generated });
  });
  app.post('/api/preflight', async (req, res) => {
    const proposed = req.body?.proposed;
    if (typeof proposed !== 'string' || !proposed.trim() || proposed.length > 1000) throw new Problem(400, 'Enter a proposal of up to 1,000 characters.');
    const brief = await withState(req, (state) => {
      const evidence = findEvidence(state, proposed, { history: true, includeRejected: false, matchEnvironment: false });
      const related = new Set(evidence.map((item) => item.sourceId));
      const open = state.changes.filter((change) => change.status === 'review required' &&
        (related.has(change.sourceId) || change.affected.some((hit) => related.has(hit.sourceId))));
      return { evidence, open: open.map((change) => ({ id: change.id, title: getSource(state, change.sourceId).title })) };
    });
    res.json(brief);
  });
  app.use('/api', (_req, _res, next) => next(new Problem(404, 'API route does not exist.')));
  const assets = resolve(root, 'dist');
  if (existsSync(assets)) app.use(express.static(assets));
  else {
    app.use(express.static(resolve(root, 'public')));
    app.get('/', (_req, res) => res.status(503).send('Run npm run build to generate the interface.'));
  }
  app.use((error, _req, res, _next) => {
    const status = error instanceof multer.MulterError ? 400 : error.status ?? 500;
    if (status >= 500) console.error('Request failed', { code: error.code, name: error.name });
    // Replace the new cookie set for this request too, so a reload starts cleanly.
    if (error.sessionExpired) res.clearCookie(cookieName, cookieOptions);
    res.status(status).json({ error: status >= 500 ? 'The request failed. Please retry.' : error.message,
      ...(demoLogin && status === 401 && { login: 'roles' }) });
  });
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  app.listen(port, host, () => console.log(`Neural Nexus listening on ${host}:${port}`));
}
