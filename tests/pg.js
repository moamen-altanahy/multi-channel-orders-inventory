// A throwaway PostgreSQL with the real schema and the real seed, for the tests.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function startDb() {
    // A database this run was already given is used as it is: CI starts one Postgres for the whole
    // job, and starting a second one beside it only made the suite slower. Without one, the suite
    // brings its own throwaway server.
    if (process.env.DATABASE_URL) {
        return { url: process.env.DATABASE_URL, stop: async () => {} };
    }
    const EmbeddedPostgres = (await import('embedded-postgres')).default;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-pg-'));
    const port = 56500 + Math.floor(Math.random() * 400);
    const pg = new EmbeddedPostgres({
        databaseDir: dir, user: 'postgres', password: 'postgres', port,
        persistent: false, onLog: () => {}, onError: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('orders');
    const url = `postgres://postgres:postgres@localhost:${port}/orders`;
    process.env.DATABASE_URL = url;
    const r = spawnSync(process.execPath, ['db/seed.mjs'], { env: process.env, encoding: 'utf8', cwd: path.join(__dirname, '..') });
    if (r.status !== 0) throw new Error(`seed failed: ${r.stderr || r.stdout}`);
    return { url, stop: async () => { await pg.stop(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

module.exports = { startDb };
