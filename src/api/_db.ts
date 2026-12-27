import { Pool } from 'pg';

// One pool per process, kept on the global object so a warm function reuses it instead of opening a
// connection per request.
const globalRef = globalThis as typeof globalThis & { __p16pool?: Pool };
let cached: Pool | undefined = globalRef.__p16pool;
if (!cached) {
  cached = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('neon.tech') ? { rejectUnauthorized: false } : undefined,
    max: 3,
  });
  globalRef.__p16pool = cached;
}
const poolRef = cached;

// After the block above the pool always exists; the non-null assertion says so once, here.
export const pool = poolRef as Pool;
