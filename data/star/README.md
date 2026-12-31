# Star export

Written by `scripts/export_star.mjs` out of the app's own Postgres database. No row is typed by hand; an empty table is written with its header and says 0 rows.

| file | table | rows | columns |
| --- | --- | --- | --- |
| `audit.csv` | audit | 0 | id, ts, action, request_id, detail |
| `order_items.csv` | order_items | 1255 | id, order_id, product_id, qty, unit_price |
| `orders.csv` | orders | 403 | id, invoice, channel, customer, country, ordered_at, total, units, source |
| `products.csv` | products | 40 | id, sku, name, price, units_sold_dec2011, opening_stock, stock, reorder_level |
