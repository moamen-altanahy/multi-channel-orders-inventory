// Local development server: the same handlers Vercel runs, plus the operations routes and
// the static dashboard. CI uses this to exercise the real HTTP surface.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { ApiRequest, ApiResponse } from './lib/http';
import orders = require('./api/orders');
import audit = require('./api/audit');
import products = require('./api/products');
import stats = require('./api/stats');
import { pool } from './api/_db';
import { repoRoot } from './lib/paths';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const kit = require('./ops/kit_node.cjs');

type Handler = (req: ApiRequest, res: ApiResponse) => unknown;
const ROUTES: Record<string, Handler> = {
  '/api/orders': orders as unknown as Handler,
  '/api/audit': audit as unknown as Handler,
  '/api/products': products as unknown as Handler,
  '/api/stats': stats as unknown as Handler,
};
const STATIC: Record<string, string> = {
  '/': 'index.html', '/app.js': 'app.js', '/kit.css': 'kit.css', '/kit.js': 'kit.js',
  '/demo/video': 'docs/walkthrough-video.mp4'
};
const PORT = Number(process.env.PORT || 3000);

function dbCheck(): unknown {
  return pool.query('SELECT 1');
}

const server = http.createServer(async (req, res) => {
  const request = req as ApiRequest;
  const response = res as ApiResponse;
  // The same headers Vercel applies to every path (see vercel.json), so a local run and the
  // deployed site answer alike - the e2e check found the deployed-only gap.
  // Count this request towards the latency and 5xx numbers /api/metrics reports.
  kit.observe(request, response);
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  try {
    if (await kit.handleRaw(request, response, { appName: 'Multi-channel Orders and Inventory', dbCheck })) return;

    const url = new URL(String(req.url || '/'), 'http://localhost');
    const clean = url.pathname.replace(/\/+$/, '') || '/';

    if (ROUTES[clean]) {
      request.query = Object.fromEntries(url.searchParams);
      if (req.method === 'POST' || req.method === 'PUT') {
        try {
          const raw = await kit.readBodyLimited(request, 64 * 1024);
          request.body = raw ? JSON.parse(raw) : {};
        } catch (e) {
          response.statusCode = 400;
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          return response.end(JSON.stringify({ error: 'invalid_json' }));
        }
      }
      // The Vercel runtime adds these helpers to the response object; local runs need them too.
      response.status = (code: number) => { response.statusCode = code; return response; };
      response.json = (body: unknown) => {
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(JSON.stringify(body));
        return response;
      };
      response.send = (body: unknown) => response.end(typeof body === 'string' ? body : JSON.stringify(body));
      return ROUTES[clean](request, response);
    }

    const file = STATIC[clean];
    if (file) {
      // The project root, found rather than assumed: the same source runs from src/ (the tests) and
      // from the repository root (the compiled server), and both serve public/.
      const full = path.join(repoRoot(), 'public', file);
      const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css'
        : file.endsWith('.mp4') ? 'video/mp4' : 'text/html';
      response.setHeader('Content-Type', type + '; charset=utf-8');
      return fs.createReadStream(full).pipe(response);
    }

    response.statusCode = 404;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    return response.end(JSON.stringify({ error: 'not found' }));
  } catch (e) {
    kit.log('error', 'unhandled', { error: String(((e as Error) && (e as Error).message) || e) });
    if (!response.headersSent) {
      response.statusCode = 500;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    return response.end(JSON.stringify({ error: 'internal error' }));
  }
});

server.listen(PORT, () => console.log(`multi-channel orders on http://localhost:${PORT}`));
export = server;
