"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
const _db_1 = require("./_db");
const _limit_1 = require("./_limit");
const H = __importStar(require("../lib/hardening"));
module.exports = H.wrap(async (req, res, id) => {
    if ((0, _limit_1.limited)(req, res))
        return; // per-client read budget, before any work
    {
        if (req.method !== 'GET')
            return H.fail(res, id, 405, 'method_not_allowed');
        const [byChannel, totals, low, top] = await Promise.all([
            _db_1.pool.query(`select channel, count(*)::int as orders, sum(total)::float8 as revenue, sum(units)::int as units
                    from orders group by channel order by revenue desc`),
            _db_1.pool.query(`select count(*)::int as orders, coalesce(sum(total),0)::float8 as revenue,
                         coalesce(sum(units),0)::int as units,
                         count(*) filter (where source='app')::int as app_orders from orders`),
            _db_1.pool.query(`select count(*)::int as n from products where stock <= reorder_level`),
            _db_1.pool.query(`select p.name, sum(i.qty)::int as units, sum(i.qty*i.unit_price)::float8 as revenue
                    from order_items i join products p on p.id=i.product_id
                   group by p.name order by units desc limit 10`),
        ]);
        const data = {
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
