# Technical decisions — Multi-channel orders and inventory

## D-001 — Overselling is prevented in the database, not in the UI

**Chosen.** The order-posting path locks the product row inside the same transaction that writes the order and the
stock movement, and checks the quantity inside the lock.
**Rejected.** Checking stock in the browser, or in a read before the write.
**Why.** Two orders for the last unit is the normal failure of a shop system; a lock is the only thing that holds under
concurrency.
**Cost.** Throughput on one SKU is serialised for the length of the transaction, and a slow transaction shows up as
latency rather than as a wrong number.

## D-002 — Cancellations read the movement history

**Chosen.** Returning stock reads `stock_movements` for that order and reverses exactly what it took.
**Rejected.** A running total on the product row that the cancel path decrements.
**Why.** The movements are the record of what happened; a running total can be right while the history is wrong.
**Cost.** Cancelling costs a query over the movements instead of a single update.

## D-003 — Real orders, stated assumptions

**Chosen.** The 400 seeded orders are real December 2011 invoices; opening stock (twice the month's units) and reorder
levels (15% of the month, minimum 5) are labelled assumptions in the UI and the README.
**Rejected.** Presenting a plausible opening stock as if the dataset had one.
**Why.** The dataset has no stock column. A reader has to know which numbers came from the data and which were chosen
to make the replay possible.
**Cost.** The stock figures are not "the shop's" stock, and the page has to keep saying so.

## D-004 — Channel is a rule over real attributes

**Chosen.** Not the United Kingdom means `export`; any line of 100 units or more means `wholesale`; otherwise `retail`.
**Rejected.** A random assignment, or a channel column the dataset does not have.
**Why.** The rule is checkable against the invoice and produces a mix that behaves like a real one.
**Cost.** The channel is an interpretation, not a fact, and the README says so.

## D-005 — Numbers on the status page come from the run

**Chosen.** `status.json` is written from the test, e2e and load outputs.
**Rejected.** Typed numbers.
**Why.** A generated file exposes a broken run instead of hiding it.
**Cost.** The current file records 35 passed and 2 failed in the same run, so it overstates the suite until a clean run
replaces it.

## Limits of the free tier

- A restore drill runs and its report is committed: `scripts/restore-drill.mjs` restores a backup into a scratch database and compares every table's row count; the last run compared 3 tables and 2 rows and they matched (`docs/restore-drill.json`).
- No staging deployment is live yet: the branch and the Vercel project exist and the deploy is scheduled.
- Assumptions (opening stock, reorder level, channel rule) are part of the demo, not of the data.
