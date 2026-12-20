'use strict';
const { pool } = require('./_db');
const { limited } = require('./_limit');
const H = require('../lib/hardening.cjs');
module.exports = H.wrap(async (req, res, id) => {
    if (limited(req, res)) return;   // per-client read budget, before any work
  {
    if (req.method !== 'GET') return H.fail(res, id, 405, 'method_not_allowed');
    const { rows } = await pool.query(
      `select id, sku, name, price::float8 as price, stock, reorder_level as "reorderLevel",
              units_sold_dec2011 as "unitsSold", opening_stock as "openingStock",
              (stock <= reorder_level) as "low"
         from products order by name asc`
    );
    res.status(200).json({ count: rows.length, products: rows });
  }
});
