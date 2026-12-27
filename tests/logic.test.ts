import * as L from '../src/lib/logic';

test('opening stock is twice December units sold', () => {
  expect(L.openingStock(0)).toBe(0);
  expect(L.openingStock(120)).toBe(240);
  expect(() => L.openingStock(-1)).toThrow();
});

test('reorder level has a floor of 5 units', () => {
  expect(L.reorderLevel(10)).toBe(5);
  expect(L.reorderLevel(200)).toBe(30);
});

test('channel rule: export beats wholesale, wholesale beats retail', () => {
  expect(L.assignChannel('Germany', [{ qty: 500, price: 1 }])).toBe('export');
  expect(L.assignChannel('United Kingdom', [{ qty: 500, price: 1 }])).toBe('wholesale');
  expect(L.assignChannel('United Kingdom', [{ qty: 12, price: 1 }])).toBe('retail');
  expect(() => L.assignChannel('United Kingdom', [])).toThrow();
});

test('order total is quantity times price, rounded to cents', () => {
  expect(L.orderTotal([{ qty: 3, price: 2.5 }, { qty: 2, price: 0.1 }])).toBe(7.7);
  expect(L.orderTotal([])).toBe(0);
});

test('stock check rejects overselling and unknown SKUs', () => {
  const stock = new Map([['A', 5], ['B', 0]]);
  expect(L.checkStock([{ sku: 'A', qty: 5, price: 1 }], stock).ok).toBe(true);
  const over = L.checkStock([{ sku: 'A', qty: 6, price: 1 }], stock);
  expect(over.ok).toBe(false);
  expect(over.shortages[0].reason).toBe('insufficient_stock');
  expect(over.shortages[0].available).toBe(5);
  const unknown = L.checkStock([{ sku: 'Z', qty: 1, price: 1 }], stock);
  expect(unknown.shortages[0].reason).toBe('unknown_sku');
});

test('stock check merges duplicate SKU lines before comparing', () => {
  const stock = { A: 5 };
  const r = L.checkStock([{ sku: 'A', qty: 3 }, { sku: 'A', qty: 3 }], stock);
  expect(r.ok).toBe(false);
  expect(r.shortages[0].requested).toBe(6);
});

test('stock check rejects zero, negative and fractional quantities', () => {
  const stock = { A: 100 };
  for (const qty of [0, -2, 1.5, 'x']) {
    const r = L.checkStock([{ sku: 'A', qty }], stock);
    expect(r.ok).toBe(false);
    expect(r.shortages[0].reason).toBe('invalid_qty');
  }
});

test('order validation names every missing field', () => {
  const bad = L.validateOrder({ channel: 'telepathy', items: [] });
  expect(bad.ok).toBe(false);
  expect(bad.errors.length).toBe(3);
  const good = L.validateOrder({ channel: 'website', customer: 'Nour', items: [{ sku: 'A', qty: 1, price: 1 }] });
  expect(good.ok).toBe(true);
});

// db/schema.sql is applied by hand; a database created before the audit table existed answered 500
// on /api/audit. These pin the create-then-read order and the retry after a failure.
const ensureMod = require('../db/ensure');

test('ensureAudit creates the table once and then stays quiet', async () => {
  ensureMod.__reset();
  const calls: string[] = [];
  const pool = { query(sql: string) { calls.push(String(sql).replace(/\s+/g, ' ').trim()); return Promise.resolve({ rows: [] }); } };
  await ensureMod.ensureAudit(pool);
  await ensureMod.ensureAudit(pool);
  expect(calls.filter((c) => /^create table if not exists audit/i.test(c)).length).toBe(1);
  expect(calls.some((c) => /^create index if not exists audit_ts_idx/i.test(c))).toBe(true);
  ensureMod.__reset();
});

test('a failed create is retried on the next request', async () => {
  ensureMod.__reset();
  let n = 0;
  const pool = { query() { n += 1; return n === 1 ? Promise.reject(new Error('nope')) : Promise.resolve({ rows: [] }); } };
  await expect(ensureMod.ensureAudit(pool)).rejects.toThrow();
  await ensureMod.ensureAudit(pool);
  expect(n).toBeGreaterThanOrEqual(3);
  ensureMod.__reset();
});
