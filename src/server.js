import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { extname, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { demo, demoChangeText, demoReviewer, feedback, findEvidence, getSource, ingest, kinds, Problem, review, versionStatus } from './domain.js';
import { createStore } from './store.js';
import { answer, modelConfig } from './model.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5_000_000, files: 1, fields: 12, fieldSize: 60_000 } });
const digest = (value) => createHash('sha256').update(value).digest('hex');
const equal = (left, right) => timingSafeEqual(Buffer.from(digest(left), 'hex'), Buffer.from(digest(right), 'hex'));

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
  return { ...metadata, text, origin: originalname.slice(0, 180) };
}

export function createApp(env = process.env, store = createStore(env.DATABASE_URL)) {
  const app = express();
  const isDemo = env.DEMO_MODE !== 'false';
  const secure = env.NODE_ENV === 'production';
  if (env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  if (secure && isDemo && env.DATABASE_URL) throw new Error('Use a separate store for public synthetic demos.');
  if (secure && isDemo && !env.DEMO_SESSION_SECRET) throw new Error('Set DEMO_SESSION_SECRET for a public demo.');
  const key = env.DEMO_SESSION_SECRET || randomBytes(32).toString('hex');
  const configured = JSON.parse(env.NEXUS_ACCOUNTS || '[]');
  if (!isDemo && (!env.DATABASE_URL || !configured.length || configured.some((actor) =>
    !actor.id || !/^[a-zA-Z0-9_-]{1,80}$/.test(actor.workspace || '') || !/^[a-f0-9]{64}$/.test(actor.tokenHash || '') || !['reviewer', 'contributor'].includes(actor.role)))) {
    throw new Error('Private mode requires Postgres and valid NEXUS_ACCOUNTS.');
  }
  const model = modelConfig(env);
  const sign = (value) => createHmac('sha256', key).update(value).digest('base64url');
  const starter = new Map();
  const seeded = (id) => {
    if (!starter.has(id)) {
      if (starter.size >= 40) starter.delete(starter.keys().next().value);
      starter.set(id, demo());
    }
    return starter.get(id);
  };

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
  if (env.CLOUD_DEMO !== 'true') {
    app.use('/api', rateLimit({ windowMs: 60_000, limit: 150, standardHeaders: 'draft-8', legacyHeaders: false }));
  }
  app.use('/api', express.json({ limit: '72kb' }), (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method) && req.get('X-Nexus-Request') !== '1') return next(new Problem(403, 'Use the application to submit this request.'));
    if (isDemo) {
      const value = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith('nexus_demo='))?.slice(11);
      const [id, sig] = value?.split('.') ?? [];
      const fresh = !(id && sig && /^[a-z0-9-]{36}$/.test(id) && equal(sig, sign(id)));
      const workspace = fresh ? randomUUID() : id;
      if (fresh) res.cookie('nexus_demo', `${workspace}.${sign(workspace)}`, { httpOnly: true, sameSite: 'strict', secure, maxAge: 86_400_000 });
      req.actor = { ...demoReviewer, workspace };
      req.seed = () => structuredClone(seeded(workspace));
    } else {
      const token = req.get('Authorization')?.match(/^Bearer (.{32,256})$/)?.[1];
      req.actor = token && configured.find((actor) => equal(actor.tokenHash, digest(token)));
      if (!req.actor) return next(new Problem(401, 'Enter a valid workspace access token.'));
    }
    return next();
  });

  const workspaceLimit = (limit) => rateLimit({
    windowMs: 60_000, limit, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: (req) => req.actor.workspace,
  });
  if (env.CLOUD_DEMO === 'true') app.use('/api', workspaceLimit(150));
  const withState = (req, fn, write = false) => store.run(req.actor.workspace, fn, { write, seed: req.seed });
  app.get('/api/state', async (req, res) => {
    const state = await withState(req, (workspace) => workspace, isDemo);
    res.json({ ...state, demo: isDemo, storage: store.kind, role: req.actor.role, actor: req.actor.id, kinds, model: model?.name ?? null });
  });
  app.post('/api/ingest', upload.single('file'), async (req, res) => {
    const input = await extract(req);
    res.json(await withState(req, (state) => ingest(state, req.actor, input), true));
  });
  app.post('/api/demo/propose', async (req, res) => {
    if (!isDemo) throw new Problem(404, 'Demo is disabled.');
    res.json(await withState(req, (state) => {
      const source = state.sources.find((entry) => entry.kind === 'policy' && entry.title === 'Production retry policy' && entry.project === 'Platform');
      if (!source) throw new Problem(404, 'Demo policy is unavailable.');
      return ingest(state, req.actor, { sourceId: source.id, text: demoChangeText, origin: 'Synthetic demo fixture' });
    }, true));
  });
  app.post('/api/demo/reset', async (req, res) => {
    if (!isDemo) throw new Problem(404, 'Demo is disabled.');
    const seed = demo();
    starter.set(req.actor.workspace, seed);
    await withState(req, (state) => Object.assign(state, seed), true);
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
    const evidence = await withState(req, (state) => findEvidence(state, query, { followup, history: history === true }));
    res.json(await answer(followup ? `Previous question: ${followup}\nCurrent question: ${query}` : query, evidence, useModel === true ? model : undefined));
  });
  app.post('/api/preflight', async (req, res) => {
    const proposed = req.body?.proposed;
    if (typeof proposed !== 'string' || !proposed.trim() || proposed.length > 1000) throw new Problem(400, 'Enter a proposal of up to 1,000 characters.');
    const brief = await withState(req, (state) => {
      const evidence = findEvidence(state, proposed, { history: true, includeRejected: false });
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
    res.status(status).json({ error: status >= 500 ? 'The request failed. Please retry.' : error.message });
  });
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  app.listen(port, host, () => console.log(`Neural Nexus listening on ${host}:${port}`));
}
