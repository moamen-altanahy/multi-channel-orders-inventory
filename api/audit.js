'use strict';
const { pool } = require('./_db');
const { ensureAudit } = require('../db/ensure');
const H = require('../lib/hardening.cjs');

// A stranger can open this: the newest audit rows, with no customer data in them, so the claim
// "there is an audit log" is checkable from outside the app rather than taken on trust.
module.exports = H.wrap(async (req, res) => {
  await ensureAudit(pool);
  const limit = Math.min(Number(req.query && req.query.limit) || 25, 100);
  const { rows } = await pool.query(
    'select id, ts, action, request_id from audit order by ts desc limit $1', [limit]);
  res.status(200).json({ count: rows.length, rows });
});
