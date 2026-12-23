'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../lib/logic.cjs');

test('opening stock is twice December units sold', () => {
  assert.equal(L.openingStock(0), 0);
  assert.equal(L.openingStock(120), 240);
  assert.throws(() => L.openingStock(-1));
});

test('reorder level has a floor of 5 units', () => {
  assert.equal(L.reorderLevel(10), 5);
  assert.equal(L.reorderLevel(200), 30);
});

test('channel rule: export beats wholesale, wholesale beats retail', () => {
  assert.equal(L.assignChannel('Germany', [{ qty: 500 }]), 'export');
  assert.equal(L.assignChannel('United Kingdom', [{ qty: 500 }]), 'wholesale');
  assert.equal(L.assignChannel('United Kingdom', [{ qty: 12 }]), 'retail');
  assert.throws(() => L.assignChannel('United Kingdom', []));
});

test('order total is quantity times price, rounded to cents', () => {
  assert.equal(L.orderTotal([{ qty: 3, price: 2.5 }, { qty: 2, price: 0.1 }]), 7.7);
  assert.equal(L.orderTotal([]), 0);
});

test('stock check rejects overselling and unknown SKUs', () => {
  const stock = new Map([['A', 5], ['B', 0]]);
  assert.equal(L.checkStock([{ sku: 'A', qty: 5 }], stock).ok, true);
  const over = L.checkStock([{ sku: 'A', qty: 6 }], stock);
  assert.equal(over.ok, false);
  assert.equal(over.shortages[0].reason, 'insufficient_stock');
  assert.equal(over.shortages[0].available, 5);
  const unknown = L.checkStock([{ sku: 'Z', qty: 1 }], stock);
  assert.equal(unknown.shortages[0].reason, 'unknown_sku');
});

test('stock check merges duplicate SKU lines before comparing', () => {
  const stock = { A: 5 };
  const r = L.checkStock([{ sku: 'A', qty: 3 }, { sku: 'A', qty: 3 }], stock);
  assert.equal(r.ok, false);
  assert.equal(r.shortages[0].requested, 6);
});

test('stock check rejects zero, negative and fractional quantities', () => {
  const stock = { A: 100 };
  for (const qty of [0, -2, 1.5, 'x']) {
    const r = L.checkStock([{ sku: 'A', qty }], stock);
    assert.equal(r.ok, false);
    assert.equal(r.shortages[0].reason, 'invalid_qty');
  }
});

test('order validation names every missing field', () => {
  const bad = L.validateOrder({ channel: 'telepathy', items: [] });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 3);
  const good = L.validateOrder({ channel: 'website', customer: 'Nour', items: [{ sku: 'A', qty: 1 }] });
  assert.equal(good.ok, true);
});

// db/schema.sql is applied by hand; a database created before the audit table existed answered 500
// on /api/audit. These pin the create-then-read order and the retry after a failure.
const ensureMod = require('../db/ensure');

test('ensureAudit creates the table once and then stays quiet', async () => {
  ensureMod.__reset();
  const calls = [];
  const pool = { query(sql) { calls.push(String(sql).replace(/\s+/g, ' ').trim()); return Promise.resolve({ rows: [] }); } };
  await ensureMod.ensureAudit(pool);
  await ensureMod.ensureAudit(pool);
  assert.equal(calls.filter((c) => /^create table if not exists audit/i.test(c)).length, 1);
  assert(calls.some((c) => /^create index if not exists audit_ts_idx/i.test(c)));
  ensureMod.__reset();
});

test('a failed create is retried on the next request', async () => {
  ensureMod.__reset();
  let n = 0;
  const pool = { query() { n += 1; return n === 1 ? Promise.reject(new Error('nope')) : Promise.resolve({ rows: [] }); } };
  await assert.rejects(() => ensureMod.ensureAudit(pool));
  await ensureMod.ensureAudit(pool);
  assert(n >= 3, `expected a retry, saw ${n}`);
  ensureMod.__reset();
});
