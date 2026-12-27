import { pool } from './_db';
import { limited } from './_limit';
import * as H from '../lib/hardening';
export = H.wrap(async (req: any, res: any, id: string) => {
    if (limited(req, res)) return;   // per-client read budget, before any work
  {
    if (req.method !== 'GET') return H.fail(res, id, 405, 'method_not_allowed');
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
    const data: Record<string, unknown> = {
      byChannel: byChannel.rows,
      totals: totals.rows[0],
      lowStock: low.rows[0].n,
      topProducts: top.rows,
    };
    const section = req.query && req.query.section;
    if (section) {
      if (!Object.prototype.hasOwnProperty.call(data, section)) {
        return H.fail(res, id, 400, 'unknown_section', { available: Object.keys(data).sort() });
      }
      return res.status(200).json({ [section]: data[section] });
    }
    res.status(200).json(data);
  }
});
