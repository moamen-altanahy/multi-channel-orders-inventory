# Architecture — Multi-channel Orders and Inventory

الطلبات والمخزون متعدد القنوات

## What it does

Keeps stock correct across sales channels: orders reserve stock, cancellations return it, and the dashboard shows revenue, units and low-stock items per channel.

## Shape

- Runtime: Node.js 22, Vercel serverless functions, PostgreSQL, static UI
- Entry points: api/orders.js, api/products.js, api/stats.js (functions), server.js (local server), public/ (UI)
- Data: PostgreSQL: orders, order_items, products, stock movements; seeded from the UCI Online Retail II dataset
- Operations endpoints added by the production kit: `GET /health`, `GET /status`, `GET /status.json`,
  `POST /api/errors`, `GET /api/errors/summary`.

## Request path

1. A request arrives with (or is given) an `X-Request-ID`. Every response carries it back.
2. Security headers are set once, in one place, before any route runs.
3. Writes pass a per-client rate limit whose budget comes from the environment, so CI can raise it.
4. The route validates its input, runs its query or transaction, and answers JSON.
5. The access log writes one JSON object per line: timestamp, level, request id, method, path, status, duration.
6. An unexpected failure answers a JSON error with the request id and logs the stack under the same id, so a
   user's screenshot can be traced to one log line.

## Routes

- `GET /api/orders`
- `POST /api/orders`
- `GET /api/products`
- `POST /api/products`
- `GET /api/stats`

## Where the numbers on /status come from

`.github/workflows/ci.yml` runs the test suite with coverage, starts the app, runs the end-to-end checks and
the load test, then `scripts/status-report.mjs` (or `status_report.py`) writes `status.json` from those
outputs and commits it back with `[skip ci]`. The deployed app serves that file at `/status.json` and renders
it at `/status`. No number on that page is typed by hand.

## Health

`/health` checks the dependencies the app cannot work without (the database, and the cache where there is
one) and answers 200 when they respond, 503 when one does not. It never needs a login, so a monitor can call it.

## Limits of the free tier

See `docs/DECISIONS.md`, section "Limits of the free tier".
