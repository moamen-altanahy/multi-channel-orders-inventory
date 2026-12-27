// The operations surface against a real PostgreSQL: health, status page, numbers file, error sink.
import { startDb } from './pg';

let db, server, base;

beforeAll(async () => {
    db = await startDb();
    process.env.PORT = String(57000 + Math.floor(Math.random() * 400));
    server = require('../src/server');
    base = 'http://127.0.0.1:' + process.env.PORT;
    for (let i = 0; i < 40; i++) {
        try { await fetch(base + '/health'); return; } catch (e) { await new Promise((r) => setTimeout(r, 100)); }
    }
});

afterAll(async () => {
    if (server && server.closeAllConnections) server.closeAllConnections();
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    try { await require('../src/api/_db').pool.end(); } catch (e) { /* the pool may never have opened */ }
    try { await db.stop(); } catch (e) { /* the throwaway database is gone either way */ }
});

const get = async (p: string, headers?: Record<string, string>) => {
    const r = await fetch(base + p, { headers: headers || {} });
    return { status: r.status, headers: r.headers, text: await r.text() };
};

test('health answers 200 without a login and reports the database', async () => {
    const r = await get('/health');
    expect(r.status).toBe(200);
    const body = JSON.parse(r.text);
    expect(body.status).toBe('ok');
    expect(body.checks.db.ok).toBe(true);
});

test('status.json is served as JSON and the status page renders', async () => {
    const json = await get('/status.json');
    expect(json.status).toBe(200);
    expect('generated' in JSON.parse(json.text)).toBeTruthy();
    const page = await get('/status');
    expect(page.status).toBe(200);
    expect(page.text).toMatch(/Production status/);
});

test('the error sink stores a report and refuses an empty one', async () => {
    const ok = await fetch(base + '/api/errors', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'unit test error' }),
    });
    expect(ok.status).toBe(200);
    const empty = await fetch(base + '/api/errors', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    });
    expect(empty.status).toBe(400);
});

test('the API still answers from the database', async () => {
    const r = await get('/api/products');
    expect(r.status).toBe(200);
    expect(JSON.parse(r.text).count >= 1).toBeTruthy();
});

test('the dashboard endpoints answer from the database', async () => {
    const stats = await get('/api/stats');
    expect(stats.status).toBe(200);
    const body = JSON.parse(stats.text);
    expect(body && typeof body === 'object').toBeTruthy();

    const orders = await get('/api/orders?limit=5');
    expect(orders.status).toBe(200);
    expect(Array.isArray(JSON.parse(orders.text).orders)).toBeTruthy();
});

test('an invalid order is refused with a 400, not a 500', async () => {
    const r = await fetch(base + '/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
    });
    expect(r.status).toBe(400);
    const body = await r.json();
    expect(body.error).toBeTruthy();
});

test('an unknown API path answers 404', async () => {
    const r = await get('/api/does-not-exist');
    expect(r.status).toBe(404);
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
    expect(created.status).toBe(201);
    const order = (await created.json()).order;
    expect(order.units).toBe(1);

    const after = JSON.parse((await get('/api/products')).text).products.find((p) => p.sku === sku);
    expect(after.stock).toBe(before - 1);

    // Asking for more than the shop has is a 409, and it must not take any stock.
    const tooMany = await fetch(base + '/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel: 'website', customer: 'E2E buyer', items: [{ sku, qty: after.stock + 1 }] }),
    });
    expect(tooMany.status).toBe(409);
    const unchanged = JSON.parse((await get('/api/products')).text).products.find((p) => p.sku === sku);
    expect(unchanged.stock).toBe(after.stock);
});
