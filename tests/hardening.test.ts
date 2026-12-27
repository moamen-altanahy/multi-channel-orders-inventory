import * as H from '../src/lib/hardening';

function fakeRes(): any {
  const headers = {};
  return {
    headers,
    statusCode: 200,
    body: null,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

// The fakes stand in for the parts of the request and response the wrapper touches.
function fakeReq(over?: any): any {
  return Object.assign({ method: 'GET', headers: {}, query: {}, socket: { remoteAddress: '10.0.0.1' } }, over || {});
}

test('every response carries the security headers and a request id', async () => {
  const res = fakeRes();
  await H.wrap(async (req: any, r: any) => r.status(200).json({ ok: true }))(fakeReq(), res);
  expect(res.statusCode).toBe(200);
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['x-frame-options']).toBe('DENY');
  expect(res.headers['referrer-policy']).toBe('no-referrer');
  expect(res.headers['strict-transport-security']).toMatch(/max-age=/);
  expect(res.headers['x-request-id']).toMatch(/^[0-9a-f]{32}$/);
});

test('an incoming request id is echoed back', async () => {
  const res = fakeRes();
  const req = fakeReq({ headers: { 'x-request-id': 'abc-123-XYZ' } });
  await H.wrap(async (rq, r) => r.status(200).json({}))(req, res);
  expect(res.headers['x-request-id']).toBe('abc-123-XYZ');
});

test('a malformed incoming request id is replaced, not trusted', async () => {
  const res = fakeRes();
  const req = fakeReq({ headers: { 'x-request-id': 'x' } });
  await H.wrap(async (rq, r) => r.status(200).json({}))(req, res);
  expect(res.headers['x-request-id']).not.toBe('x');
  expect(res.headers['x-request-id']).toMatch(/^[0-9a-f]{32}$/);
});

test('an unexpected failure becomes one JSON error shape with the request id', async () => {
  const res = fakeRes();
  const boom = async () => { throw new Error('connection to 10.0.0.9:5432 failed for user admin'); };
  await H.wrap(boom)(fakeReq(), res);
  expect(res.statusCode).toBe(500);
  expect(res.body.error).toBe('internal_error');
  expect(res.body.requestId).toBe(res.headers['x-request-id']);
  expect(!JSON.stringify(res.body).includes('5432')).toBeTruthy();
});

test('a handler can answer with its own 4xx and it is passed through', async () => {
  const res = fakeRes();
  const fail = async () => { const e = new Error('nope') as Error & { statusCode?: number; code?: string }; e.statusCode = 400; e.code = 'bad_input'; throw e; };
  await H.wrap(fail)(fakeReq(), res);
  expect(res.statusCode).toBe(400);
  expect(res.body.error).toBe('bad_input');
});

test('the wrapped response is not cacheable', async () => {
  const res = fakeRes();
  await H.wrap(async (rq, r) => r.status(200).json({}))(fakeReq(), res);
  expect(res.headers['cache-control']).toBe('no-store');
});

test('the write budget allows 20 writes an hour and then answers 429 with Retry-After', () => {
  const limiter = new H.WindowLimiter(20, 3600 * 1000);
  for (let i = 0; i < 20; i += 1) expect(limiter.check('1.2.3.4').ok).toBe(true);
  const blocked = limiter.check('1.2.3.4');
  expect(blocked.ok).toBe(false);
  expect(blocked.retryAfter > 0 && blocked.retryAfter <= 3600).toBeTruthy();
  expect(limiter.check('5.6.7.8').ok).toBe(true);
});

test('the write budget refills when the window passes', () => {
  const limiter = new H.WindowLimiter(1, 50);
  expect(limiter.check('a').ok).toBe(true);
  expect(limiter.check('a').ok).toBe(false);
  const wait = 70;
  const start = Date.now();
  while (Date.now() - start < wait) { /* wait out the window */ }
  expect(limiter.check('a').ok).toBe(true);
});

test('the client key comes from the first forwarded address', () => {
  expect(H.clientKey({ headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } } as any)).toBe('203.0.113.7');
  expect(H.clientKey({ headers: {}, socket: { remoteAddress: '10.0.0.1' } } as any)).toBe('10.0.0.1');
});

test('a section request returns only that part of the payload', () => {
  const data = { byChannel: [1], totals: { orders: 4 }, lowStock: 2, topProducts: [] };
  expect(H.pickSection(data, 'totals')).toEqual({ totals: { orders: 4 } });
  expect(H.pickSection(data, '')).toEqual(data);
});

test('an unknown section is a 400 that lists the sections that exist', () => {
  const data = { byChannel: [], totals: {} };
  // The refusal carries the status, a code and the list of sections that do exist.
  try {
    H.pickSection(data, 'nope');
    throw new Error('it did not throw');
  } catch (e) {
    const err = e as Error & { statusCode?: number; available?: string[] };
    expect(err.statusCode).toBe(400);
    expect((err.available || []).join(',')).toBe('byChannel,totals');
  }
});
