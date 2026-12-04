'use strict';
const { Pool } = require('pg');
let pool = globalThis.__p16pool;
if (!pool) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('neon.tech') ? { rejectUnauthorized: false } : undefined,
    max: 3,
  });
  globalThis.__p16pool = pool;
}
module.exports = { pool };
