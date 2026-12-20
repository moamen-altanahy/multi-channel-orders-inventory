# Runbook — Multi-channel orders and inventory

## 1. Check the service

```bash
curl -s https://multi-channel-orders-inventory.vercel.app/health | jq .
curl -s https://multi-channel-orders-inventory.vercel.app/status.json | jq '.tests, .load'
```

`/health` checks the database and answers 503 when it cannot reach it. `/status.json` is written by CI; `/status`
renders it.

## 2. Run it locally

```bash
npm ci
export DATABASE_URL="postgresql://user:pass@host/db"
node db/seed.mjs           # 40 products, 400 real December 2011 invoices
node server.js             # http://127.0.0.1:3000
```

## 3. Environment

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection string, required |
| `RATE_LIMIT` / `WRITE_LIMIT_PER_HOUR` | request and write budgets |
| `GIT_COMMIT`, `APP_VERSION` | reported on `/health` |

## 4. Tests, the way CI runs them

```bash
node scripts/test-run.mjs 'tests/*.test.cjs'
node tests/api.e2e.mjs              # against a running app
node scripts/load-test.mjs          # 200 requests
node scripts/status-report.mjs      # writes status.json
```

## 5. Deploy

Push to `main`; Vercel deploys the functions and `DATABASE_URL` comes from the project settings. CI commits the fresh
`status.json`.

## 6. Rollback

Revert the commit and push. The database is external and the schema is created, not migrated destructively; a rollback
does not touch stock, which means a bad stock write survives a rollback and has to be corrected with a movement.

## 7. Backup and restore

```bash
node scripts/backup-restore-drill.mjs    # when present: dump, restore, compare row counts
pg_dump "$DATABASE_URL" -Fc > inventory-$(date +%F).dump
```

No drill result is recorded in `status.json` for this project; the export is the only backup that exists.

## 8. When something looks wrong

1. `GET /health` — the database check.
2. `GET /api/stats` — products, orders and low-stock counts; a zero means the seed did not run.
3. `GET /api/products` — check the stock of the SKU in question.
4. Take `X-Request-ID` from the header and grep the logs.
5. Read the load block in `status.json` including the error count.

| Symptom | Likely cause | What to do |
| --- | --- | --- |
| An order is refused | not enough stock, checked inside the transaction | expected: the system refuses to oversell |
| Stock looks lower than the replay implies | opening stock is an assumption (twice the month's units) | compare with the movement history |
| Test count looks contradictory | the committed `status.json` says 35 passed and 2 failed | re-run the pipeline before quoting it |
| Every request fails | `DATABASE_URL` missing on the host | set it and redeploy |
