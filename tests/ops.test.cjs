// The operations surface against a real PostgreSQL: health, status page, numbers file, error sink.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { startDb } = require('./pg');

let db, server, base;

before(async () => {
    db = await startDb();
    process.env.PORT = String(57000 + Math.floor(Math.random() * 400));
    server = require('../server.js');
    base = 'http://127.0.0.1:' + process.env.PORT;
    for (let i = 0; i < 40; i++) {
        try { await fetch(base + '/health'); return; } catch (e) { await new Promise((r) => setTimeout(r, 100)); }
    }
});

after(async () => {
    if (server && server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => (server ? server.close(r) : r()));
    try { await require('../api/_db').pool.end(); } catch (e) { /* the pool may never have opened */ }
    try { await db.stop(); } catch (e) { /* the throwaway database is gone either way */ }
});

const get = async (p, headers) => {
    const r = await fetch(base + p, { headers: headers || {} });
    return { status: r.status, headers: r.headers, text: await r.text() };
};

test('health answers 200 without a login and reports the database', async () => {
    const r = await get('/health');
    assert.equal(r.status, 200);
    const body = JSON.parse(r.text);
    assert.equal(body.status, 'ok');
    assert.equal(body.checks.db.ok, true);
});

test('status.json is served as JSON and the status page renders', async () => {
    const json = await get('/status.json');
    assert.equal(json.status, 200);
    assert.ok('generated' in JSON.parse(json.text));
    const page = await get('/status');
    assert.equal(page.status, 200);
    assert.match(page.text, /Production status/);
});

test('the error sink stores a report and refuses an empty one', async () => {
    const ok = await fetch(base + '/api/errors', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'unit test error' }),
    });
    assert.equal(ok.status, 200);
    const empty = await fetch(base + '/api/errors', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(empty.status, 400);
});

test('the API still answers from the database', async () => {
    const r = await get('/api/products');
    assert.equal(r.status, 200);
    assert.ok(JSON.parse(r.text).count >= 1);
});

test('the dashboard endpoints answer from the database', async () => {
    const stats = await get('/api/stats');
    assert.equal(stats.status, 200);
    const body = JSON.parse(stats.text);
    assert.ok(body && typeof body === 'object');

    const orders = await get('/api/orders?limit=5');
    assert.equal(orders.status, 200);
    assert.ok(Array.isArray(JSON.parse(orders.text).orders));
});

test('an invalid order is refused with a 400, not a 500', async () => {
    const r = await fetch(base + '/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
    });
    assert.equal(r.status, 400);
    const body = await r.json();
    assert.ok(body.error);
});

test('an unknown API path answers 404', async () => {
    const r = await get('/api/does-not-exist');
    assert.equal(r.status, 404);
});

test('a valid order is accepted, takes stock, and refuses to oversell', async () => {
    const products = JSON.parse((await get('/api/products')).text).products;
    const sku = products[0].sku;
    const before = products[0].stock;

    const created = await fetch(base + '/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel: 'website', customer: 'E2E buyer', items: [{ sku, qty: 1 }] }),
    });
    assert.equal(created.status, 201);
    const order = (await created.json()).order;
    assert.equal(order.units, 1);

    const after = JSON.parse((await get('/api/products')).text).products.find((p) => p.sku === sku);
    assert.equal(after.stock, before - 1);

    // Asking for more than the shop has is a 409, and it must not take any stock.
    const tooMany = await fetch(base + '/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel: 'website', customer: 'E2E buyer', items: [{ sku, qty: after.stock + 1 }] }),
    });
    assert.equal(tooMany.status, 409);
    const unchanged = JSON.parse((await get('/api/products')).text).products.find((p) => p.sku === sku);
    assert.equal(unchanged.stock, after.stock);
});
