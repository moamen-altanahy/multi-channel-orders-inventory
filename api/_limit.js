"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clientKey = clientKey;
exports.limited = limited;
const WINDOW_MS = Number(process.env.RATE_WINDOW_MS || 60 * 1000);
const BUDGET = Number(process.env.RATE_LIMIT || 120);
const hits = new Map();
function clientKey(req) {
    const fwd = req.headers && (req.headers['x-forwarded-for'] || req.headers['X-Forwarded-For']);
    const first = typeof fwd === 'string' ? fwd.split(',')[0].trim() : '';
    return first || (req.socket && req.socket.remoteAddress) || 'unknown';
}
// Returns true when the request was refused and the answer has already been sent.
function limited(req, res) {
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
        if (typeof res.status === 'function')
            res.status(429);
        else
            res.statusCode = 429;
        res.end(JSON.stringify({ error: 'rate limited', budget: BUDGET + ' per minute', retryAfter: retry }));
        return true;
    }
    seen.push(now);
    hits.set(key, seen);
    return false;
}
