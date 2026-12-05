// One-click role sign-in for the isolated synthetic PRISM preview.
//
// Anyone who can reach the app can choose any of these identities, so this mode
// is only for synthetic data. It cannot be combined with real accounts, it is
// confined to one synthetic organization, and it proves nothing about which
// person is using an identity.
//
// The browser sends an identity key and nothing else. Department, role, user ID
// and organization come from the table below and server configuration.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { Problem } from './domain.js';

export const demoIdentities = Object.freeze({
  buyer: Object.freeze({ id: 'buyer', title: 'Synthetic Procurement Buyer', department: 'procurement', role: 'contributor' }),
  reviewer: Object.freeze({ id: 'reviewer', title: 'Synthetic Procurement Reviewer', department: 'procurement', role: 'reviewer' }),
  planner: Object.freeze({ id: 'planner', title: 'Synthetic Production Planner', department: 'production', role: 'reader' }),
});

const maxSeconds = 28_800;
const cookiePattern = /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

export function createDemoLogin(env, store, { secure }) {
  if (env.PRISM_MODE !== 'true' || env.DEMO_MODE !== 'false') throw new Error('Demo login requires the private PRISM runtime.');
  if (JSON.parse(env.NEXUS_ACCOUNTS || '[]').length !== 0) throw new Error('Demo login cannot run beside configured accounts.');
  const secret = env.PRISM_DEMO_SESSION_SECRET;
  if (!(secret?.length >= 32)) throw new Error('Demo login requires a PRISM_DEMO_SESSION_SECRET of at least 32 characters.');
  const workspace = env.PRISM_DEMO_WORKSPACE;
  if (!/^prism-(preview|demo)-[a-z0-9-]{8,60}$/.test(workspace ?? '')) {
    throw new Error('Demo login requires a synthetic PRISM_DEMO_WORKSPACE named prism-preview-* or prism-demo-*.');
  }
  const ttl = Number(env.PRISM_DEMO_SESSION_TTL_SECONDS ?? 3600);
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > maxSeconds) throw new Error('PRISM_DEMO_SESSION_TTL_SECONDS must be an integer between 1 and 28800.');

  const name = secure ? '__Host-nexus_prism' : 'nexus_prism';
  const options = { httpOnly: true, sameSite: 'strict', secure, path: '/' };
  const sign = (id) => createHmac('sha256', secret).update(`neural-nexus:prism-demo:v1:${workspace}:${id}`).digest('base64url');

  // The session ID, only if this server signed the cookie.
  function cookieSession(req) {
    const value = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
    const [, id, signature] = value?.match(cookiePattern) ?? [];
    return id && timingSafeEqual(Buffer.from(signature), Buffer.from(sign(id))) ? id : undefined;
  }

  const view = (key) => ({ identity: key, ...demoIdentities[key] });

  return {
    cookieSession,
    async authenticate(req) {
      const id = cookieSession(req);
      const key = id && await store.session(workspace, id);
      if (!key || !Object.hasOwn(demoIdentities, key)) {
        throw new Problem(401, id ? 'Your session ended. Choose an identity to continue.' : 'Choose an identity to continue.');
      }
      // The cookie is shared by every tab. Each request names the session its page
      // was loaded with, so a page can never act as an identity chosen elsewhere.
      const expected = req.get('X-Nexus-Session');
      if (expected ? expected !== id : req.path !== '/state') {
        throw new Problem(401, 'The signed-in identity changed. Choose an identity to continue.');
      }
      req.actor = { ...demoIdentities[key], workspace };
      req.session = id;
    },
    mount(app) {
      const limit = (limitOptions) => rateLimit({
        windowMs: 60_000, standardHeaders: 'draft-8', legacyHeaders: false,
        validate: { xForwardedForHeader: false }, ...limitOptions,
      });
      app.post('/api/session',
        // Separate verified sessions get independent switch budgets; unverified callers
        // and aggregate requests stay under bounded shared ceilings so rotating cookies
        // cannot bypass the limit.
        limit({ limit: 30, skip: (req) => !cookieSession(req), keyGenerator: (req) => cookieSession(req) }),
        limit({ limit: 60, skip: (req) => Boolean(cookieSession(req)) }),
        limit({ limit: 120 }),
        async (req, res) => {
        const key = req.body?.identity;
        if (Object.keys(req.body ?? {}).length !== 1 || typeof key !== 'string' || !Object.hasOwn(demoIdentities, key)) {
          throw new Problem(400, 'Choose one of the listed demo identities.');
        }
        const previous = cookieSession(req);
        if (previous) await store.closeSession(workspace, previous);
        const id = randomUUID();
        await store.openSession(workspace, id, key, ttl);
        res.cookie(name, `${id}.${sign(id)}`, { ...options, maxAge: ttl * 1000 });
        // The page names this session from its first request, even if another tab
        // replaces the shared cookie before that request is sent.
        res.status(201).json({ ...view(key), session: id });
      });
      app.delete('/api/session', async (req, res) => {
        const id = cookieSession(req);
        const expected = req.get('X-Nexus-Session');
        // Only the signed cookie can end a session. A page signing out an identity it
        // no longer holds (already closed by that switch) must not end the newer one.
        if (!expected || expected === id) {
          if (id) await store.closeSession(workspace, id);
          res.clearCookie(name, options);
        }
        res.json({ signedOut: true });
      });
    },
  };
}
