// eslint-disable-next-line @typescript-eslint/no-var-requires
const kit = require('../ops/kit_node.cjs');
import * as H from '../lib/hardening';

// Vercel answers each file under api/ as its own function, so the kit's own /api/metrics branch in
// handleRaw never sees the request: without this file the path is a plain 404. Same body, same shape
// as every other project.
export = H.wrap(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(kit.metricsBody());
});
