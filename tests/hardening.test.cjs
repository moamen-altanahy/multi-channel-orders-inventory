'use strict';
const test = require('node:test');
const assert = require('node:assert');
const H = require('../lib/hardening.cjs');

function fakeRes() {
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

function fakeReq(over) {
  return Object.assign({ method: 'GET', headers: {}, query: {}, socket: { remoteAddress: '10.0.0.1' } }, over || {});
}

test('every response carries the security headers and a request id', async () => {
  const res = fakeRes();
  await H.wrap(async (req, r) => r.status(200).json({ ok: true }))(fakeReq(), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-frame-options'], 'DENY');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  assert.match(res.headers['strict-transport-security'], /max-age=/);
  assert.match(res.headers['x-request-id'], /^[0-9a-f]{32}$/);
});

test('an incoming request id is echoed back', async () => {
  const res = fakeRes();
  const req = fakeReq({ headers: { 'x-request-id': 'abc-123-XYZ' } });
  await H.wrap(async (rq, r) => r.status(200).json({}))(req, res);
  assert.equal(res.headers['x-request-id'], 'abc-123-XYZ');
});

test('a malformed incoming request id is replaced, not trusted', async () => {
  const res = fakeRes();
  const req = fakeReq({ headers: { 'x-request-id': 'x' } });
  await H.wrap(async (rq, r) => r.status(200).json({}))(req, res);
  assert.notEqual(res.headers['x-request-id'], 'x');
  assert.match(res.headers['x-request-id'], /^[0-9a-f]{32}$/);
});

test('an unexpected failure becomes one JSON error shape with the request id', async () => {
  const res = fakeRes();
  const boom = async () => { throw new Error('connection to 10.0.0.9:5432 failed for user admin'); };
  await H.wrap(boom)(fakeReq(), res);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.error, 'internal_error');
  assert.equal(res.body.requestId, res.headers['x-request-id']);
  assert.ok(!JSON.stringify(res.body).includes('5432'), 'the driver message must not reach the client');
});

test('a handler can answer with its own 4xx and it is passed through', async () => {
  const res = fakeRes();
  const fail = async () => { const e = new Error('nope'); e.statusCode = 400; e.code = 'bad_input'; throw e; };
  await H.wrap(fail)(fakeReq(), res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'bad_input');
});

test('the wrapped response is not cacheable', async () => {
  const res = fakeRes();
  await H.wrap(async (rq, r) => r.status(200).json({}))(fakeReq(), res);
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('the write budget allows 20 writes an hour and then answers 429 with Retry-After', () => {
  const limiter = new H.WindowLimiter(20, 3600 * 1000);
  for (let i = 0; i < 20; i += 1) assert.equal(limiter.check('1.2.3.4').ok, true, 'write ' + i);
  const blocked = limiter.check('1.2.3.4');
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter > 0 && blocked.retryAfter <= 3600);
  assert.equal(limiter.check('5.6.7.8').ok, true, 'another client keeps its own budget');
});

test('the write budget refills when the window passes', () => {
  const limiter = new H.WindowLimiter(1, 50);
  assert.equal(limiter.check('a').ok, true);
  assert.equal(limiter.check('a').ok, false);
  const wait = 70;
  const start = Date.now();
  while (Date.now() - start < wait) { /* wait out the window */ }
  assert.equal(limiter.check('a').ok, true);
});

test('the client key comes from the first forwarded address', () => {
  assert.equal(H.clientKey({ headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } }), '203.0.113.7');
  assert.equal(H.clientKey({ headers: {}, socket: { remoteAddress: '10.0.0.1' } }), '10.0.0.1');
});

test('a section request returns only that part of the payload', () => {
  const data = { byChannel: [1], totals: { orders: 4 }, lowStock: 2, topProducts: [] };
  assert.deepEqual(H.pickSection(data, 'totals'), { totals: { orders: 4 } });
  assert.deepEqual(H.pickSection(data, ''), data);
});

test('an unknown section is a 400 that lists the sections that exist', () => {
  const data = { byChannel: [], totals: {} };
  assert.throws(() => H.pickSection(data, 'nope'), (e) => e.statusCode === 400 && e.available.join(',') === 'byChannel,totals');
});
