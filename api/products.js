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
        const { rows } = await _db_1.pool.query(`select id, sku, name, price::float8 as price, stock, reorder_level as "reorderLevel",
              units_sold_dec2011 as "unitsSold", opening_stock as "openingStock",
              (stock <= reorder_level) as "low"
         from products order by name asc`);
        res.status(200).json({ count: rows.length, products: rows });
    }
});
