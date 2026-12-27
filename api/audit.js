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
const { ensureAudit } = require('../db/ensure');
const H = __importStar(require("../lib/hardening"));
module.exports = H.wrap(async (req, res) => {
    // Audit rows carry request ids and timestamps of real changes: not public. Fail closed when the
    // key is missing, so a forgotten setting can never mean a public log.
    const key = process.env.AUDIT_KEY;
    if (!key) {
        res.status(503).json({ error: 'the audit log is not exposed: AUDIT_KEY is not configured on this deployment' });
        return;
    }
    const sent = String((req.headers && req.headers['x-audit-key']) || '');
    const a = Buffer.from(sent);
    const b = Buffer.from(key);
    if (a.length !== b.length || !require('node:crypto').timingSafeEqual(a, b)) {
        res.status(401).json({ error: 'audit log requires the x-audit-key header' });
        return;
    }
    await ensureAudit(_db_1.pool);
    const limit = Math.min(Number(req.query && req.query.limit) || 25, 100);
    const { rows } = await _db_1.pool.query('select id, ts, action, request_id from audit order by ts desc limit $1', [limit]);
    res.status(200).json({ count: rows.length, rows });
});
