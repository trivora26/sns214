import serverless from 'serverless-http';
import { createApp } from '../src/server.js';

// Only these two secrets reach the hosted app. In particular, any inherited
// owner DATABASE_URL or PG* configuration is never passed on.
export const hostedEnv = (env: Record<string, string | undefined> = process.env) => ({
  NODE_ENV: 'production',
  CLOUD_DEMO: 'true',
  DEMO_SESSION_SECRET: env.NEXUS_CLOUD_SESSION_SECRET,
  DEMO_DATABASE_URL: env.DEMO_DATABASE_URL,
  DEMO_SESSION_TTL_SECONDS: env.DEMO_SESSION_TTL_SECONDS,
});

export const isApiPath = (path: string) => path === '/health' || path.startsWith('/api/');

const maxBytes = 5_200_000;

async function readBody(request: Request): Promise<Buffer | null> {
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks);
      size += value.byteLength;
      if (size > maxBytes) return null;
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// The app is built on first API use, so a configuration problem returns 503 for
// the API without taking down a Function's stateless routes.
export function createApiAdapter(build = () => createApp(hostedEnv())) {
  let handle: ReturnType<typeof serverless> | undefined;
  return async function api(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      handle ??= serverless(build(), { binary: ['multipart/form-data'] });
    } catch (error) {
      console.error('API configuration failed', { message: (error as Error).message });
      return Response.json(path === '/health' ? { status: 'unavailable' } : { error: 'The service is unavailable.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    const body = await readBody(request);
    if (!body) return Response.json({ error: 'Request is too large.' }, { status: 413 });
    const result: any = await handle({
      version: '2.0',
      rawPath: path,
      rawQueryString: url.search.slice(1),
      headers: Object.fromEntries(request.headers.entries()),
      requestContext: { http: { method: request.method, path, sourceIp: '127.0.0.1' } },
      body: body.length ? body.toString('base64') : undefined,
      isBase64Encoded: !!body.length,
    }, {});
    const headers = new Headers(result.headers);
    for (const value of result.cookies ?? []) headers.append('set-cookie', value);
    return new Response(request.method === 'HEAD' || [204, 304].includes(result.statusCode) ? null :
      result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body, { headers, status: result.statusCode });
  };
}
