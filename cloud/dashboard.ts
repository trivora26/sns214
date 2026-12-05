import { createApiAdapter, isApiPath } from './adapter.ts';
import assets from './assets.generated.js';

const types = { '/': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export function dashboard(api = createApiAdapter()) {
  return {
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
      if (!isApiPath(path)) return new Response('Unknown endpoint', { status: 404 });
      return api(request);
    },
  };
}

export default dashboard();
