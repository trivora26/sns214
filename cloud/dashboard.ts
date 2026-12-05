import serverless from 'serverless-http';
import { createApp } from '../src/server.js';
import assets from './assets.generated.js';

const app = createApp({ NODE_ENV: 'production', CLOUD_DEMO: 'true', DEMO_SESSION_SECRET: process.env.NEXUS_CLOUD_SESSION_SECRET });
const handle = serverless(app, { binary: ['multipart/form-data'] });
const types = { '/': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (Object.hasOwn(assets, path) && ['GET', 'HEAD'].includes(request.method)) {
      const headers = {
        'Content-Type': types[path === '/' ? '/' : path.slice(path.lastIndexOf('.'))] ?? 'application/octet-stream',
        'Cache-Control': path === '/' ? 'no-cache' : 'public, max-age=31536000, immutable',
        'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      };
      return new Response(request.method === 'HEAD' ? null : assets[path], { headers });
    }
    if (path !== '/health' && !path.startsWith('/api/')) return new Response('Unknown endpoint', { status: 404 });
    const maxBytes = 5_200_000;
    let body = Buffer.alloc(0);
    if (request.body) {
      const reader = request.body.getReader();
      const chunks = [];
      let size = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxBytes) return Response.json({ error: 'Request is too large.' }, { status: 413 });
          chunks.push(value);
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      body = Buffer.concat(chunks);
    }
    const result = await handle({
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
  },
};
