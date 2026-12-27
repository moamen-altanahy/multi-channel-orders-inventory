# Multi-channel orders and inventory (Postgres + Vercel)

A working order and inventory system, not a mockup: a real Postgres database, real stock that goes down when an order is placed, and a server that rejects overselling inside a database transaction.

**Live:** https://multi-channel-orders-inventory.vercel.app

## Dataset

- Source: UCI Machine Learning Repository, **Online Retail II** — https://archive.ics.uci.edu/dataset/502/online+retail+ii (CC BY 4.0)

[![CI](https://github.com/moamen-altanahy/multi-channel-orders-inventory/actions/workflows/ci.yml/badge.svg)](https://github.com/moamen-altanahy/multi-channel-orders-inventory/actions/workflows/ci.yml)

**Stack:** TypeScript (strict) · Node 22 · PostgreSQL 16 · Jest · Playwright
**Tests:** 29 unit and integration tests under Jest, the API end-to-end checks and 6 Playwright browser tests run on every push. The badge is the latest CI run; the status page prints the counts from that run.
- What is used: December 2011 invoices. The catalogue is the 40 SKUs with the highest December revenue; the seeded orders are the 400 earliest real invoices of that month with their real invoice numbers, customers, countries, dates, quantities and unit prices.
- Scale in the database: 40 products, 400 orders, 1,252 order lines, **£68,696.37** revenue, **19,305** units.

## What is real and what is a stated assumption

| Part | Source |
| --- | --- |
| Product names, SKUs, prices | Real, from the dataset |
| Seeded orders (invoice, customer, country, date, quantity, price) | Real December 2011 invoices |
| Channel of each seeded order | Rule over real invoice attributes: not United Kingdom → `export`; any line ≥ 100 units → `wholesale`; else `retail` |
| Opening stock | **Assumption**: twice the December units sold for that SKU, so the system starts with headroom. After the 400 real invoices are replayed, stock is opening minus what those invoices sold |
| Reorder level | **Assumption**: 15% of December units sold, minimum 5 units |
| Orders you place in the app | Written to Postgres, tagged `source = app` in the orders table |

The page states this in the footer and in the "Source" column: seeded orders read "Real invoice", app orders read "This app".

## What the app does

- **Overview** — orders, revenue, units, low-stock count; revenue by channel; top 10 products by units. All from SQL aggregates, no hard-coded numbers.
- **Products & stock** — current stock per SKU with a low-stock filter and a search box, sortable, CSV export.
- **New order** — pick a channel, a customer, add lines, submit. The server locks the product rows (`SELECT … FOR UPDATE`), re-checks stock, inserts the order and lines, decrements stock, and commits. If any line exceeds stock it rolls back and answers `409` with the shortages.
- **Orders** — every order with channel, customer, date, lines, units, total and source, filterable by channel.

## API

| Route | Method | What it does |
| --- | --- | --- |
| `/api/products` | GET | Products with stock, opening stock, reorder level |
| `/api/stats` | GET | Totals, revenue by channel, low-stock count, top products |
| `/api/orders` | GET | Orders (`?channel=`, `?limit=`) |
| `/api/orders` | POST | Create an order: `{channel, customer, items:[{sku, qty}]}` → `201`, `400` on invalid input, `409` on insufficient stock |

## Run it

```bash
npm install
export DATABASE_URL=postgresql://...     # any Postgres 14+
npm run seed                              # schema + seed from db/seed.json
npm test                                  # 8 unit tests on the order rules
npx vercel dev                            # or: vercel --prod
```

`db/seed.json` holds the extracted December 2011 slice; regenerate it from the raw CSV with the extraction in the commit history if needed.

## Tests

`tests/logic.test.cjs` (node:test, no dependencies) covers the rules the server depends on: opening stock, reorder level, channel assignment, order totals, stock checking (oversell, unknown SKU, duplicate lines, invalid quantities) and order validation.

Live checks run against the deployed API:

```bash
curl -s https://multi-channel-orders-inventory.vercel.app/api/stats
curl -s -X POST https://multi-channel-orders-inventory.vercel.app/api/orders \
  -H 'Content-Type: application/json' \
  -d '{"channel":"website","customer":"Test","items":[{"sku":"23843","qty":2}]}'
```

## العربية

نظام طلبات ومخزون حقيقي: قاعدة بيانات Postgres، ومخزون ينقص فعليًا عند تسجيل الطلب، وخادم يرفض البيع بأكثر من المخزون داخل معاملة (transaction) واحدة.

- البيانات: كتالوج المنتجات وطلبات الفواتير من مجموعة UCI — Online Retail II (رخصة CC BY 4.0). 40 منتجًا و400 فاتورة حقيقية من ديسمبر 2011، بإجمالي 68,696.37 جنيهًا إسترلينيًا و19,305 وحدة.
- المخزون الافتتاحي **افتراض** موضّح: ضعف الكميات المبيعة في ديسمبر لكل منتج، وبعد إعادة تشغيل الفواتير الحقيقية يصبح المخزون هو الافتتاحي ناقص المبيع.
- القناة محسوبة بقاعدة على بيانات الفاتورة نفسها: خارج المملكة المتحدة → تصدير، وأي صنف 100 وحدة أو أكثر → جملة، وإلا تجزئة.
- التبويبات: نظرة عامة، المنتجات والمخزون، طلب جديد، الطلبات. تسجيل الطلب يكتب في Postgres ويخصم من المخزون، ويرفض الطلب إذا لم يكفِ المخزون.

**الرابط:** https://multi-channel-orders-inventory.vercel.app

## Screenshots

`screenshots/ov.png`, `pr.png`, `new.png`, `or.png` — captured from the live deployment at 390px wide.

## Production status

This deployment reports its own numbers. `GET /status` is a page inside the app that shows the test
count, coverage, the last CI run, a live health probe and the measured p95 response time; the same
numbers are available as JSON at `GET /status.json`. They are written by the CI pipeline from the
test, coverage and load runs and committed back, never typed by hand.

- `GET /health` — dependency check, 200 when everything answers, 503 when one does not; no login.
- `GET /status` — the status page; `GET /status.json` — the raw numbers.
- `POST /api/errors` — browser error reports; `GET /api/errors/summary` — the count and the last few.
- `GET /api/metrics` — requests served, 5xx count and p50/p95/p99 latency for this process since it started (per instance, not fleet-wide). In the repo and covered by a test; **not live yet**: the deployment that would publish it never ran, so the live host still answers 404 on this path. `/api/stats` is a different endpoint: business totals (revenue by channel, low stock, top products), live and unchanged.
- `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/RUNBOOK.md`, `docs/CASE-STUDY.md`.
