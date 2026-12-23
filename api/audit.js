'use strict';
const { pool } = require('./_db');
const { ensureAudit } = require('../db/ensure');
const H = require('../lib/hardening.cjs');

// A stranger can open this: the newest audit rows, with no customer data in them, so the claim
// "there is an audit log" is checkable from outside the app rather than taken on trust.
module.exports = H.wrap(async (req, res) => {
  // Audit rows carry request ids and timestamps of real changes: not public. Fail closed when the
  // key is missing, so a forgotten setting can never mean a public log.
  const key = process.env.AUDIT_KEY;
  if (!key) {
    res.status(503).json({ error: 'the audit log is not exposed: AUDIT_KEY is not configured on this deployment' });
    return;
  }
  const sent = String((req.headers && req.headers['x-audit-key']) || '');
  const a = Buffer.from(sent);
  const b = Buffer.from(key);
  if (a.length !== b.length || !require('node:crypto').timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'audit log requires the x-audit-key header' });
    return;
  }
  await ensureAudit(pool);
  const limit = Math.min(Number(req.query && req.query.limit) || 25, 100);
  const { rows } = await pool.query(
    'select id, ts, action, request_id from audit order by ts desc limit $1', [limit]);
  res.status(200).json({ count: rows.length, rows });
});
