"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pool = void 0;
const pg_1 = require("pg");
// One pool per process, kept on the global object so a warm function reuses it instead of opening a
// connection per request.
const globalRef = globalThis;
let cached = globalRef.__p16pool;
if (!cached) {
    cached = new pg_1.Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('neon.tech') ? { rejectUnauthorized: false } : undefined,
        max: 3,
    });
    globalRef.__p16pool = cached;
}
const poolRef = cached;
// After the block above the pool always exists; the non-null assertion says so once, here.
exports.pool = poolRef;
