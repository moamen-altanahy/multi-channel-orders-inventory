"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WindowLimiter = exports.SECURITY_HEADERS = void 0;
exports.requestId = requestId;
exports.setHeaders = setHeaders;
exports.fail = fail;
exports.wrap = wrap;
exports.clientKey = clientKey;
exports.pickSection = pickSection;
// Request plumbing shared by the API handlers: request ids, security headers, one error
// shape, and a small in-process write budget. Kept free of I/O so it can be tested with
// fake request/response objects.
const node_crypto_1 = __importDefault(require("node:crypto"));
exports.SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};
function requestId(req) {
    const given = req && req.headers && (req.headers['x-request-id'] || req.headers['X-Request-Id']);
    if (typeof given === 'string' && /^[A-Za-z0-9._-]{6,64}$/.test(given))
        return given;
    return node_crypto_1.default.randomBytes(16).toString('hex');
}
function setHeaders(res, id) {
    for (const [k, v] of Object.entries(exports.SECURITY_HEADERS))
        res.setHeader(k, v);
    res.setHeader('X-Request-ID', id);
}
function fail(res, id, status, error, extra) {
    const body = Object.assign({ error, requestId: id }, extra || {});
    res.status(status).json(body);
}
// Wraps a handler so every response carries the headers, the request id is echoed back,
// and an unexpected failure answers with one JSON shape instead of the driver's message.
function wrap(handler) {
    return async function wrapped(req, res) {
        const id = requestId(req);
        setHeaders(res, id);
        res.setHeader('Cache-Control', 'no-store');
        try {
            return await handler(req, res, id);
        }
        catch (e) {
            const err = e;
            const status = Number(err && err.statusCode) >= 400 && Number(err && err.statusCode) < 600 ? Number(err.statusCode) : 500;
            return fail(res, id, status, status === 500 ? 'internal_error' : (err.code || 'request_failed'));
        }
    };
}
class WindowLimiter {
    limit;
    windowMs;
    hits;
    constructor(limit, windowMs) {
        this.limit = limit;
        this.windowMs = windowMs;
        this.hits = new Map();
    }
    check(key) {
        const now = Date.now();
        const entry = this.hits.get(key);
        if (!entry || now - entry.start >= this.windowMs) {
            this.hits.set(key, { start: now, count: 1 });
            return { ok: true, remaining: this.limit - 1, retryAfter: 0 };
        }
        if (entry.count >= this.limit) {
            return { ok: false, remaining: 0, retryAfter: Math.ceil((this.windowMs - (now - entry.start)) / 1000) };
        }
        entry.count += 1;
        return { ok: true, remaining: this.limit - entry.count, retryAfter: 0 };
    }
    clear() {
        this.hits.clear();
    }
}
exports.WindowLimiter = WindowLimiter;
function clientKey(req) {
    const fwd = req && req.headers && (req.headers['x-forwarded-for'] || req.headers['X-Forwarded-For']);
    const ip = (typeof fwd === 'string' && fwd.split(',')[0].trim()) || (req && req.socket && req.socket.remoteAddress) || 'unknown';
    return ip;
}
// ?section= returns one part of a payload instead of the whole of it.
function pickSection(data, section) {
    if (!section)
        return data;
    if (!Object.prototype.hasOwnProperty.call(data, section)) {
        const err = new Error('unknown section');
        err.statusCode = 400;
        err.code = 'unknown_section';
        err.available = Object.keys(data).sort();
        throw err;
    }
    return { [section]: data[section] };
}
