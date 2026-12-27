import { pool } from './_db';
const { ensureAudit } = require('../db/ensure');
import { limited } from './_limit';
import * as L from '../lib/logic';
import * as H from '../lib/hardening';

// Saving an order is a write: 20 an hour per client, then 429 with Retry-After.
const WRITE_LIMITER = new H.WindowLimiter(20, 60 * 60 * 1000);
const MAX_BODY_BYTES = 64 * 1024;

async function list(req: any, res: any): Promise<void> {
  const channel = req.query && req.query.channel;
  const limit = Math.min(Number(req.query && req.query.limit) || 60, 200);
  const params: unknown[] = [];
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
  res.status(200).json({ count: rows.length, orders: rows });
}

async function create(req: any, res: any, id: string): Promise<void> {
  const declared = Number(req.headers && (req.headers['content-length'] || 0));
  if (declared > MAX_BODY_BYTES) return H.fail(res, id, 413, 'body_too_large');
  const v = L.validateOrder(req.body || {});
  if (!v.ok) return H.fail(res, id, 400, 'invalid_order', { errors: v.errors });

  const client = await pool.connect();
  try {
    await client.query('begin');
    const skus = [...new Set(v.items.map((i: any) => String(i.sku)))];
    const { rows: prods } = await client.query(
      `select id, sku, name, price::float8 as price, stock from products where sku = any($1) for update`,
      [skus]
    );
    const stock = new Map(prods.map((p: any) => [p.sku, p.stock] as [string, number]));
    const check = L.checkStock(v.items as Array<{ sku: string; qty: unknown }>, stock);
    if (!check.ok) {
      await client.query('rollback');
      return H.fail(res, id, 409, 'stock_conflict', { shortages: check.shortages });
    }
    const bySku = new Map(prods.map((p: any) => [p.sku, p] as [string, any]));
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
    await ensureAudit(client);
    await client.query(
      `insert into audit (action, request_id, detail) values ($1,$2,$3)`,
      ['POST /api/orders', id || null, JSON.stringify({ order: orderId, units })]
    );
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
    throw e;
  } finally {
    client.release();
  }
}

export = H.wrap(async (req: any, res: any, id: string) => {
    if (limited(req, res)) return;   // per-client read budget, before any work
  if (req.method === 'GET') return list(req, res);
  if (req.method === 'POST') {
    const budget = WRITE_LIMITER.check(H.clientKey(req));
    if (!budget.ok) {
      res.setHeader('Retry-After', String(budget.retryAfter));
      return H.fail(res, id, 429, 'too_many_writes', { retryAfter: budget.retryAfter });
    }
    return create(req, res, id);
  }
  return H.fail(res, id, 405, 'method_not_allowed');
});

module.exports.WRITE_LIMITER = WRITE_LIMITER;
