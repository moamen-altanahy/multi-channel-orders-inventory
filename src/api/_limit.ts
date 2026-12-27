// Per-client rate limit, shared by every handler. In-process: each function instance keeps its own
// window, which is the honest shape on a serverless host - a burst is limited, a global quota is not
// claimed. 120 requests a minute per client, then 429 with Retry-After.
import type { ApiRequest, ApiResponse } from '../lib/http';

const WINDOW_MS = Number(process.env.RATE_WINDOW_MS || 60 * 1000);
const BUDGET = Number(process.env.RATE_LIMIT || 120);
const hits = new Map<string, number[]>();

export function clientKey(req: ApiRequest): string {
  const fwd = req.headers && (req.headers['x-forwarded-for'] || req.headers['X-Forwarded-For']);
  const first = typeof fwd === 'string' ? fwd.split(',')[0].trim() : '';
  return first || (req.socket && req.socket.remoteAddress) || 'unknown';
}

// Returns true when the request was refused and the answer has already been sent.
export function limited(req: ApiRequest, res: ApiResponse): boolean {
  const key = clientKey(req);
  const now = Date.now();
  const seen = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (seen.length >= BUDGET) {
    hits.set(key, seen);
    const retry = Math.ceil((WINDOW_MS - (now - seen[0])) / 1000) + 1;
    if (typeof res.setHeader === 'function') {
      res.setHeader('Retry-After', String(retry));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    if (typeof res.status === 'function') res.status(429); else res.statusCode = 429;
    res.end(JSON.stringify({ error: 'rate limited', budget: BUDGET + ' per minute', retryAfter: retry }));
    return true;
  }
  seen.push(now);
  hits.set(key, seen);
  return false;
}
