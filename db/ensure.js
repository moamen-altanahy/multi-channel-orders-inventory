'use strict';

// db/schema.sql is applied by hand, so a database created before the audit table existed answered
// 500 on /api/audit and failed the insert inside the order transaction. This creates it on first
// use instead. Memoised per process; a failure is not memoised, so the next request tries again.
let ready = null;

function ensureAudit(pool) {
  if (!ready) {
    ready = pool.query(`create table if not exists audit (
      id bigserial primary key,
      ts timestamptz not null default now(),
      action text not null,
      request_id text,
      detail jsonb
    )`).then(function () {
      return pool.query('create index if not exists audit_ts_idx on audit (ts desc)');
    }).catch(function (e) { ready = null; throw e; });
  }
  return ready;
}

module.exports = { ensureAudit, __reset: function () { ready = null; } };
