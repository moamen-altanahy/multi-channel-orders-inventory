'use strict';
const kit = require('../ops/kit_node.cjs');
const H = require('../lib/hardening.cjs');

// Vercel answers each file under api/ as its own function, so the kit's own /api/metrics branch in
// handleRaw never sees the request: without this file the path is a plain 404. Same body, same shape
// as every other project.
module.exports = H.wrap(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(kit.metricsBody());
});
