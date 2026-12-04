'use strict';
const { pool } = require('./_db');
module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
    const [byChannel, totals, low, top] = await Promise.all([
      pool.query(`select channel, count(*)::int as orders, sum(total)::float8 as revenue, sum(units)::int as units
                    from orders group by channel order by revenue desc`),
      pool.query(`select count(*)::int as orders, coalesce(sum(total),0)::float8 as revenue,
                         coalesce(sum(units),0)::int as units,
                         count(*) filter (where source='app')::int as app_orders from orders`),
      pool.query(`select count(*)::int as n from products where stock <= reorder_level`),
      pool.query(`select p.name, sum(i.qty)::int as units, sum(i.qty*i.unit_price)::float8 as revenue
                    from order_items i join products p on p.id=i.product_id
                   group by p.name order by units desc limit 10`),
    ]);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      byChannel: byChannel.rows,
      totals: totals.rows[0],
      lowStock: low.rows[0].n,
      topProducts: top.rows,
    });
  } catch (e) {
    res.status(500).json({ error: 'db_error', message: e.message });
  }
};
