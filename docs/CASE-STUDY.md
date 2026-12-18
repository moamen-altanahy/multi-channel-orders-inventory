# Case study — Multi-channel Orders and Inventory

## The problem

A seller lists the same stock on a marketplace, a web store and a phone line. Two channels selling the last unit is the normal failure: the order is accepted, the stock goes negative, and the refund is the shop's problem.

## The solution

Keeps stock correct across sales channels: orders reserve stock, cancellations return it, and the dashboard shows revenue, units and low-stock items per channel.

## What was hard

['Reserving stock has to be atomic with creating the order, so the row is locked in the same transaction and the quantity is checked inside it.', 'Cancelling an order has to return exactly the stock it took, which means the movement history is the source of truth rather than a running total.', 'The dataset is a real retail file with returns, missing customer ids and negative quantities; the seed has to keep those cases instead of cleaning them away.']

## Result

Measured on the deployment itself, from the run the status page links to:

- **35 tests passing** (27 unit/integration, 8 end-to-end), 2 failing.
- **95.4% line coverage**, 84.1% branch coverage, measured by the runner with the exclusions written in the config.
- **30 ms p95** over 200 requests at concurrency 10, 0 failed and 0 rate-limited.
- Run 50283938938 on commit 3f29521395, 2026-12-18T11:16:58.560Z.

These numbers are written by CI into `status.json` and rendered at `/status`; none of them is typed by hand.

---

Numbers in this case study come from the status page of the live deployment (`/status`), which is written by
the CI pipeline from the real test, coverage and load runs.
