'use strict';
const { pool } = require('./_db');
module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
    const { rows } = await pool.query(
      `select id, sku, name, price::float8 as price, stock, reorder_level as "reorderLevel",
              units_sold_dec2011 as "unitsSold", opening_stock as "openingStock",
              (stock <= reorder_level) as "low"
         from products order by name asc`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ count: rows.length, products: rows });
  } catch (e) {
    res.status(500).json({ error: 'db_error', message: e.message });
  }
};
