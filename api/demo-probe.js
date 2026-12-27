"use strict";
// A real transaction that fails on purpose: the row must not land, and the two counts prove it.
async function rollbackProbe(pool) {
    const client = await pool.connect();
    try {
        const before = (await client.query('SELECT COUNT(*)::int AS n FROM orders')).rows[0].n;
        let failed = null;
        try {
            await client.query('BEGIN');
            await client.query("INSERT INTO orders (channel, customer, country, total, units) VALUES ('retail', 'demo rollback probe', 'EG', 1, 1)");
            throw new Error('the demo fails on purpose, right after the insert');
        }
        catch (e) {
            failed = e.message;
            await client.query('ROLLBACK');
        }
        const after = (await client.query('SELECT COUNT(*)::int AS n FROM orders')).rows[0].n;
        return { table: 'orders', before, after, inserted: false, error: failed,
            note: 'a real transaction: the insert ran, then failed, then rolled back' };
    }
    finally {
        client.release();
    }
}
module.exports = { rollbackProbe };
module.exports = rollbackProbe;
