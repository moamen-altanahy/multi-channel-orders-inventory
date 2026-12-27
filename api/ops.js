"use strict";
// Operations function: /health, /status and /status.json (vercel.json rewrites the three
// root paths here). The numbers it serves come from status.json, written by CI.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const kit = require('../ops/kit_node.cjs');
const _limit_1 = require("./_limit");
async function handler(req, res) {
    if ((0, _limit_1.limited)(req, res))
        return;
    const kind = (req.query && req.query.kind) || 'health';
    if (kind === 'docs') {
        // The API reference, written from the handlers in this folder. /docs is rewritten here.
        const reference = {
            app: 'Multi-channel Orders and Inventory',
            endpoints: [
                { method: 'GET', path: '/api/orders', params: ['channel', 'country', 'from', 'to'], returns: 'orders with their items, newest first' },
                { method: 'POST', path: '/api/orders', body: ['channel', 'customer', 'country', 'items[{sku, qty, price}]'], returns: 'the saved order and its id', limits: '20 writes an hour per client' },
                { method: 'GET', path: '/api/products', returns: 'the stock catalogue with units on hand' },
                { method: 'GET', path: '/api/stats', params: ['groupBy'], returns: 'totals per channel, country or month' },
                { method: 'GET', path: '/health', returns: 'status, app, commit and the database check' },
                { method: 'GET', path: '/status', returns: 'the production status page with its nine rows' },
                { method: 'GET', path: '/status.json', returns: 'the numbers that page reads' },
                { method: 'GET', path: '/demo/limited', returns: 'the real limiter on a read-only route, 5 a minute' },
                { method: 'GET', path: '/demo/forbidden', returns: 'a real permission refusal, 403' },
                { method: 'POST', path: '/demo/rollback', returns: 'a real transaction rolled back, with row counts before and after' },
            ],
            errors: 'JSON bodies with an error field; 429 carries Retry-After; every answer carries X-Request-ID',
        };
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(reference, null, 2));
    }
    const route = kind === 'status' ? '/status' : kind === 'statusjson' ? '/status.json'
        : kind === 'demo-limited' ? '/demo/limited' : kind === 'demo-forbidden' ? '/demo/forbidden'
            : kind === 'demo-rollback' ? '/demo/rollback'
                : kind === 'demo-video' ? '/demo/video' : kind === 'statussections' ? '/status-sections.json' : '/health';
    await kit.handleRaw({ url: route, method: req.method, headers: req.headers, on: typeof req.on === 'function' ? req.on.bind(req) : undefined }, res, { appName: 'Multi-channel Orders and Inventory', dbCheck: () => require('./_db').pool.query('SELECT 1'),
        demoTxn: () => require('./demo-probe').rollbackProbe(require('./_db').pool) });
}
;
module.exports = handler;
