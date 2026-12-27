// Request plumbing shared by the API handlers: request ids, security headers, one error
// shape, and a small in-process write budget. Kept free of I/O so it can be tested with
// fake request/response objects.
import crypto from 'node:crypto';
import type { ApiRequest, ApiResponse } from './http';

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

export interface LimiterResult { ok: boolean; remaining: number; retryAfter: number }
export type StatusError = Error & { statusCode?: number; code?: string; available?: string[] };
// A handler always receives the request id; the function the wrapper returns can also be called
// without one (the tests do that), which is why its own id is optional.
export type Handler = (req: ApiRequest, res: ApiResponse, id: string) => unknown;
export type WrappedHandler = (req: ApiRequest, res: ApiResponse, id?: string) => unknown;

export function requestId(req: ApiRequest | undefined): string {
  const given = req && req.headers && (req.headers['x-request-id'] || req.headers['X-Request-Id']);
  if (typeof given === 'string' && /^[A-Za-z0-9._-]{6,64}$/.test(given)) return given;
  return crypto.randomBytes(16).toString('hex');
}

export function setHeaders(res: ApiResponse, id: string): void {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  res.setHeader('X-Request-ID', id);
}

export function fail(res: ApiResponse, id: string, status: number, error: string, extra?: Record<string, unknown>): void {
  const body = Object.assign({ error, requestId: id }, extra || {});
  (res as ApiResponse & { status(code: number): ApiResponse }).status(status).json(body);
}

// Wraps a handler so every response carries the headers, the request id is echoed back,
// and an unexpected failure answers with one JSON shape instead of the driver's message.
export function wrap(handler: Handler): WrappedHandler {
  return async function wrapped(req: ApiRequest, res: ApiResponse): Promise<unknown> {
    const id = requestId(req);
    setHeaders(res, id);
    res.setHeader('Cache-Control', 'no-store');
    try {
      return await handler(req, res, id);
    } catch (e) {
      const err = e as StatusError;
      const status = Number(err && err.statusCode) >= 400 && Number(err && err.statusCode) < 600 ? Number(err.statusCode) : 500;
      return fail(res, id, status, status === 500 ? 'internal_error' : (err.code || 'request_failed'));
    }
  };
}

export class WindowLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly hits: Map<string, { start: number; count: number }>;

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.hits = new Map();
  }

  check(key: string): LimiterResult {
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

  clear(): void {
    this.hits.clear();
  }
}

export function clientKey(req: ApiRequest | undefined): string {
  const fwd = req && req.headers && (req.headers['x-forwarded-for'] || req.headers['X-Forwarded-For']);
  const ip = (typeof fwd === 'string' && fwd.split(',')[0].trim()) || (req && req.socket && req.socket.remoteAddress) || 'unknown';
  return ip;
}

// ?section= returns one part of a payload instead of the whole of it.
export function pickSection<T extends Record<string, unknown>>(data: T, section?: string | null): Record<string, unknown> {
  if (!section) return data;
  if (!Object.prototype.hasOwnProperty.call(data, section)) {
    const err = new Error('unknown section') as StatusError;
    err.statusCode = 400;
    err.code = 'unknown_section';
    err.available = Object.keys(data).sort();
    throw err;
  }
  return { [section]: data[section] };
}
