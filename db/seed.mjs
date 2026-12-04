// Seeds Postgres from db/seed.json: the 40 highest-revenue SKUs of December 2011 and
// the 400 earliest real invoices of that month (UCI Online Retail II).
// Opening stock is an explicit assumption (2x December units sold); replaying the real
// invoices brings stock down, and the final stock is computed from opening minus sold.
import fs from 'node:fs';
import pg from 'pg';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const L = require('../lib/logic.cjs');

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL missing'); process.exit(1); }
const seed = JSON.parse(fs.readFileSync(new URL('./seed.json', import.meta.url)));
const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

const client = new pg.Client({ connectionString: url, ssl: url.includes('neon.tech') ? { rejectUnauthorized: false } : undefined });
await client.connect();
await client.query(schema);
await client.query('truncate order_items, orders, products restart identity cascade');

// products
const pv = []; const pp = [];
seed.products.forEach((p, i) => {
  const o = i * 6;
  pv.push(`($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5},$${o + 5},$${o + 6})`);
  pp.push(p.sku, p.name, p.price, p.units, L.openingStock(p.units), L.reorderLevel(p.units));
});
const { rows: prodRows } = await client.query(
  `insert into products (sku, name, price, units_sold_dec2011, opening_stock, stock, reorder_level)
   values ${pv.join(',')} returning id, sku`, pp);
const id = new Map(prodRows.map((r) => [r.sku, r.id]));

// orders (one statement, then items)
const ov = []; const op = [];
for (const o of seed.orders) {
  const merged = new Map();
  for (const l of o.lines) {
    const m = merged.get(l.sku) || { sku: l.sku, qty: 0, value: 0 };
    m.qty += l.qty; m.value += l.qty * l.price; merged.set(l.sku, m);
  }
  o.merged = [...merged.values()].map((m) => ({ sku: m.sku, qty: m.qty, price: Math.round((m.value / m.qty) * 100) / 100 }));
  const total = L.orderTotal(o.merged);
  const units = L.totalUnits(o.merged);
  const n = ov.length;
  ov.push(`($${n * 7 + 1},$${n * 7 + 2},$${n * 7 + 3},$${n * 7 + 4},$${n * 7 + 5},$${n * 7 + 6},$${n * 7 + 7},'dataset')`);
  op.push(o.invoice, L.assignChannel(o.country, o.merged), o.customer, o.country, o.date, total, units);
}
const { rows: ordRows } = await client.query(
  `insert into orders (invoice, channel, customer, country, ordered_at, total, units, source)
   values ${ov.join(',')} returning id, invoice`, op);
const oid = new Map(ordRows.map((r) => [r.invoice, r.id]));

// order items
const iv = []; const ip = [];
let k = 0;
for (const o of seed.orders) {
  for (const l of o.merged) {
    iv.push(`($${k * 4 + 1},$${k * 4 + 2},$${k * 4 + 3},$${k * 4 + 4})`);
    ip.push(oid.get(o.invoice), id.get(l.sku), l.qty, l.price);
    k++;
  }
}
await client.query(`insert into order_items (order_id, product_id, qty, unit_price) values ${iv.join(',')}`, ip);

// final stock = opening - everything the seeded invoices sold
await client.query(`
  update products p set stock = p.opening_stock - coalesce(s.qty, 0)
    from (select product_id, sum(qty)::int as qty from order_items group by 1) s
   where s.product_id = p.id`);
await client.query(`update products set stock = 0 where stock < 0`);

const { rows: summary } = await client.query(
  `select (select count(*) from products)::int as products,
          (select count(*) from orders)::int as orders,
          (select count(*) from order_items)::int as items,
          (select sum(total)::float8 from orders)::float8 as revenue,
          (select sum(units)::int from orders)::int as units,
          (select count(*) from products where stock <= reorder_level)::int as low_stock`);
console.log('seeded', JSON.stringify(summary[0]));
await client.end();
