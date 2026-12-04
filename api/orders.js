'use strict';
const { pool } = require('./_db');
const L = require('../lib/logic.cjs');

async function list(req, res) {
  const channel = req.query && req.query.channel;
  const limit = Math.min(Number(req.query && req.query.limit) || 60, 200);
  const params = [];
  let where = '';
  if (channel && channel !== 'all') {
    params.push(channel);
    where = 'where o.channel = $1';
  }
  params.push(limit);
  const { rows } = await pool.query(
    `select o.id, o.invoice, o.channel, o.customer, o.country, o.ordered_at as "orderedAt",
            o.total::float8 as total, o.units, o.source,
            (select count(*)::int from order_items i where i.order_id = o.id) as lines
       from orders o ${where}
      order by o.ordered_at desc, o.id desc
      limit $${params.length}`,
    params
  );
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ count: rows.length, orders: rows });
}

async function create(req, res) {
  const v = L.validateOrder(req.body || {});
  if (!v.ok) return res.status(400).json({ error: 'invalid_order', errors: v.errors });

  const client = await pool.connect();
  try {
    await client.query('begin');
    const skus = [...new Set(v.items.map((i) => String(i.sku)))];
    const { rows: prods } = await client.query(
      `select id, sku, name, price::float8 as price, stock from products where sku = any($1) for update`,
      [skus]
    );
    const stock = new Map(prods.map((p) => [p.sku, p.stock]));
    const check = L.checkStock(v.items, stock);
    if (!check.ok) {
      await client.query('rollback');
      return res.status(409).json({ error: 'stock_conflict', shortages: check.shortages });
    }
    const bySku = new Map(prods.map((p) => [p.sku, p]));
    const lines = [...check.merged].map(([sku, qty]) => ({
      product: bySku.get(sku),
      qty,
      price: bySku.get(sku).price,
    }));
    const total = L.orderTotal(lines.map((l) => ({ qty: l.qty, price: l.price })));
    const units = L.totalUnits(lines);

    const { rows: ord } = await client.query(
      `insert into orders (channel, customer, total, units, source) values ($1,$2,$3,$4,'app') returning id, ordered_at`,
      [v.channel, v.customer, total, units]
    );
    const orderId = ord[0].id;
    for (const l of lines) {
      await client.query(`insert into order_items (order_id, product_id, qty, unit_price) values ($1,$2,$3,$4)`, [
        orderId,
        l.product.id,
        l.qty,
        l.price,
      ]);
      await client.query(`update products set stock = stock - $1 where id = $2`, [l.qty, l.product.id]);
    }
    await client.query('commit');
    res.status(201).json({
      order: {
        id: orderId,
        channel: v.channel,
        customer: v.customer,
        total,
        units,
        orderedAt: ord[0].ordered_at,
        lines: lines.map((l) => ({ sku: l.product.sku, name: l.product.name, qty: l.qty, unitPrice: l.price })),
      },
    });
  } catch (e) {
    try { await client.query('rollback'); } catch (_) {}
    res.status(500).json({ error: 'db_error', message: e.message });
  } finally {
    client.release();
  }
}

module.exports = async (req, res) => {
  if (req.method === 'GET') return list(req, res);
  if (req.method === 'POST') return create(req, res);
  return res.status(405).json({ error: 'GET or POST only' });
};
