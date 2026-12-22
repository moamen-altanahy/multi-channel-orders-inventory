# Architecture — Multi-channel orders and inventory

**What it is.** A working order and inventory system on a real Postgres database: 40 products, 400 real December
2011 invoices replayed (1,252 order lines, £68,696.37, 19,305 units), stock that goes down when an order is placed, and
a server that refuses to oversell inside a database transaction. The channel of each seeded order is a rule over real
invoice attributes: not the United Kingdom means `export`, any line of 100 units or more means `wholesale`, otherwise
`retail`.

**Live.** https://multi-channel-orders-inventory.vercel.app · **Code.** https://github.com/moamen-altanahy/multi-channel-orders-inventory

## Components

| Layer | Technology | Why |
| --- | --- | --- |
| API | Node 22 serverless functions (`api/orders.js`, `api/products.js`, `api/stats.js`, `api/ops.js`) plus `server.js` for local runs | one deploy unit per route, and a plain server for the tests |
| Data | PostgreSQL (`api/_db.js`, `db/`) | the overselling guarantee needs a transaction and a row lock |
| Hardening | `lib/` (hardening, portfolio kit) | request id, headers, budgets, JSON logs, error sink, status page |
| Frontend | `public/` static UI | the dashboard is a page over the JSON API |
| Hosting | Vercel serverless functions with a hosted Postgres | the repo is the deployment |

## What is real and what is a stated assumption

| Part | Source |
| --- | --- |
| Product names, SKUs, prices | real, from UCI Online Retail II (December 2011) |
| Seeded orders | the 400 earliest real invoices of that month, with real invoice numbers, customers, countries, dates, quantities and prices |
| Channel of each seeded order | a rule over real attributes (see above) |
| Opening stock | assumption: twice the December units sold per SKU, so the replay starts with headroom |
| Reorder level | assumption: 15% of December units sold, minimum 5 |
| Orders placed in the app | written to Postgres with `source = app` |

The page states this in the footer and in a "Source" column: seeded orders read "Real invoice", app orders read "This
app".

## Data model

| Table | Carries |
| --- | --- |
| `products` | SKU, name, price, stock quantity, reorder level |
| `orders` | invoice number, customer, country, date, channel, source, total |
| `order_items` | the lines: product, quantity, unit price |
| `stock_movements` | every change with the reason and the resulting balance |
| `audit_log` | writes, with the request id |
| `error_events` | browser and server errors |

Invariants: stock never goes negative — the posting path locks the product row inside the transaction and checks the
quantity there; cancelling an order returns exactly what it took, read from the movement history rather than a running
total.

## Routes

- `GET /api/products`, `POST /api/products`
- `GET /api/orders`, `POST /api/orders`
- `GET /api/stats`
- `GET /health`, `GET /status`, `GET /status.json`, `POST /api/errors`, `GET /api/errors/summary`

## Where the numbers on the status page come from

CI runs the test suite with coverage, starts the app, runs the end-to-end checks and the load test (200 requests, p95
budget 2000 ms), and writes `status.json` from those outputs; the app serves it at `/status.json` and renders `/status`.

The committed file records 35 tests with 35 passed **and** 2 failed in the same run, which cannot both be true; the
test count is reported here as the file states it and needs a clean run before it is quoted as final.

## Known limits

- The status file contradicts itself (35 passed, 2 failed).
- A restore drill runs and its report is committed: `scripts/restore-drill.mjs` restores a backup into a scratch database and compares every table's row count; the last run compared 3 tables and 2 rows and they matched (`docs/restore-drill.json`).
- Opening stock and reorder levels are stated assumptions, not dataset columns.
- No staging deployment is live yet: the branch and the Vercel project exist and the deploy is scheduled.

## Audit log (added 22 Dec 2026)

An accepted order writes one row to `audit` **inside the same transaction** as the order and its
stock movements, so there is no state where an order exists without its audit row. `GET /api/audit`
is public and returns the newest rows — action, request id, order number — with no customer data, so
anyone can check the claim rather than trust it. Refused writes (stock conflict, validation, 429)
write no row because they changed nothing.
