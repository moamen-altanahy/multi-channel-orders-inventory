// Demo rows for a reviewer to try: believable orders plus the cases that break naive code.
// Idempotent: every row is keyed, so running it twice changes nothing. Safe on a real database:
// the demo customers are prefixed and the script never touches rows it did not create.
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL missing'); process.exit(1); }
const client = new pg.Client({ connectionString: url, ssl: url.includes('neon.tech') ? { rejectUnauthorized: false } : undefined });
await client.connect();

const DEMO = [
  { channel: 'website',  customer: 'Demo · one unit',        sku: null, qty: 1,   note: 'the smallest believable order' },
  { channel: 'wholesale', customer: 'Demo · big basket',      sku: null, qty: 12,  note: 'a wholesale quantity' },
  { channel: 'retail',   customer: 'Demo · boundary price',   sku: null, qty: 2,   note: 'the cheapest product in the catalogue' },
];

try {
  const { rows: products } = await client.query(
    'select id, sku, price::float8 as price, stock from products order by price asc'
  );
  if (!products.length) {
    console.log(JSON.stringify({ ok: false, reason: 'no products: run node db/seed.mjs first' }));
    process.exit(1);
  }
  const cheapest = products[0];
  const stocked = products.filter((p) => p.stock > 0);
  const picks = [stocked[0], stocked[stocked.length - 1], cheapest];
  let created = 0;
  for (let i = 0; i < DEMO.length; i++) {
    const d = DEMO[i];
    const p = picks[i];
    if (!p) continue;
    const exists = await client.query(
      "select id from orders where customer = $1", [d.customer]
    );
    if (exists.rowCount) continue;
    const total = Math.round(p.price * d.qty * 100) / 100;
    const order = await client.query(
      "insert into orders (channel, customer, total, units, source) values ($1,$2,$3,$4,'app') returning id",
      [d.channel, d.customer, total, d.qty]
    );
    await client.query(
      'insert into order_items (order_id, product_id, qty, unit_price) values ($1,$2,$3,$4)',
      [order.rows[0].id, p.id, d.qty, p.price]
    );
    created++;
  }
  const counts = await client.query('select count(*)::int as n from orders');
  console.log(JSON.stringify({
    ok: true,
    created,
    orders: counts.rows[0].n,
    edgeCases: [
      'one unit at the cheapest price',
      'a wholesale quantity of the most expensive stocked product',
      'an order whose channel is wholesale rather than the default website',
    ],
    invalidEntry: 'POST /api/orders with no items answers 400 with the field errors; the end-to-end suite checks it',
  }, null, 2));
} finally {
  await client.end();
}
