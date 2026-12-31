#!/usr/bin/env node
/**
 * Export this app's own Postgres database to data/star/*.csv, one CSV per table, plus a README.
 *
 * Nothing here invents a row: it reads what the app's migrate and seed scripts put in the database.
 * An empty table is written with its header and the README says zero, because a dashboard built on
 * it has to say the same thing.
 *
 *   DATABASE_URL=postgres://... node scripts/export_star.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'data', 'star');

function cell(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const tables = (await client.query(
  "select table_name from information_schema.tables where table_schema='public' order by table_name"
)).rows.map(r => r.table_name);

fs.mkdirSync(OUT, { recursive: true });
const notes = [];
for (const t of tables) {
  const res = await client.query(`select * from "${t}"`);
  const cols = res.fields.map(f => f.name);
  const lines = [cols.join(',')];
  for (const row of res.rows) lines.push(cols.map(c => cell(row[c])).join(','));
  fs.writeFileSync(path.join(OUT, t + '.csv'), lines.join('\n') + '\n', 'utf8');
  notes.push(`| \`${t}.csv\` | ${t} | ${res.rows.length} | ${cols.join(', ')} |`);
}
await client.end();
fs.writeFileSync(path.join(OUT, 'README.md'),
  '# Star export\n\n' +
  "Written by `scripts/export_star.mjs` out of the app's own Postgres database. No row is typed by hand; " +
  'an empty table is written with its header and says 0 rows.\n\n' +
  '| file | table | rows | columns |\n| --- | --- | --- | --- |\n' + notes.join('\n') + '\n', 'utf8');
console.log('wrote', tables.length + 1, 'files to data/star');
for (const n of notes) console.log(' ', n.split('|')[1].trim(), n.split('|')[3].trim(), 'rows');
