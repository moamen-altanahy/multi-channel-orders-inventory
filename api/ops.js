'use strict';
// Operations function: /health, /status and /status.json (vercel.json rewrites the three
// root paths here). The numbers it serves come from status.json, written by CI.
const kit = require('../ops/kit_node.cjs');

module.exports = async (req, res) => {
    const kind = (req.query && req.query.kind) || 'health';
    const route = kind === 'status' ? '/status' : kind === 'statusjson' ? '/status.json'
      : kind === 'demo-limited' ? '/demo/limited' : kind === 'demo-forbidden' ? '/demo/forbidden'
      : kind === 'demo-rollback' ? '/demo/rollback' : '/health';
    await kit.handleRaw(
        { url: route, method: req.method, headers: req.headers, on: typeof req.on === 'function' ? req.on.bind(req) : undefined },
        res,
        { appName: 'Multi-channel Orders and Inventory', dbCheck: () => require('./_db').pool.query('SELECT 1'),
          demoTxn: () => require('./demo-probe').rollbackProbe(require('./_db').pool) }
    );
};
