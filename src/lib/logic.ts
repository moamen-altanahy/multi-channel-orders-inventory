// Pure rules of the system. Kept free of I/O so they can be tested directly.

export interface OrderLine { sku?: string; code?: string; qty: number | string; price: number | string }
export interface Shortage { sku: string; requested: unknown; available: number; reason: 'invalid_qty' | 'unknown_sku' | 'insufficient_stock' }
export interface StockCheck { ok: boolean; shortages: Shortage[]; merged: Map<string, number> }
export interface OrderBody { channel?: string; customer?: unknown; items?: unknown }
export interface ValidatedOrder { ok: boolean; errors: string[]; channel: string | undefined; customer: string; items: unknown[] }

// Opening stock is an explicit assumption: twice the December 2011 units sold for
// that SKU. After the real December invoices are replayed, stock lands back on the
// real December units sold. See README.
export function openingStock(unitsSold: number): number {
  if (!Number.isFinite(unitsSold) || unitsSold < 0) throw new Error('unitsSold must be >= 0');
  return unitsSold * 2;
}

export function reorderLevel(unitsSold: number): number {
  return Math.max(5, Math.round(unitsSold * 0.15));
}

// Channel rule, applied identically to the seed data and available in the app:
// export if the invoice is not from the United Kingdom, wholesale if any line is
// 100 units or more, otherwise retail.
export function assignChannel(country: string, lines: OrderLine[]): string {
  if (!lines || !lines.length) throw new Error('order needs at least one line');
  if (country !== 'United Kingdom') return 'export';
  if (lines.some((l) => Number(l.qty) >= 100)) return 'wholesale';
  return 'retail';
}

export function orderTotal(lines: OrderLine[]): number {
  return Math.round(lines.reduce((s, l) => s + Number(l.qty) * Number(l.price), 0) * 100) / 100;
}

export function totalUnits(lines: OrderLine[]): number {
  return lines.reduce((s, l) => s + Number(l.qty), 0);
}

// items: [{sku, qty}]; stock: Map or plain object sku -> available units
export function checkStock(
  items: Array<{ sku: string; qty: unknown; [key: string]: unknown }>,
  stock: Map<string, number> | Record<string, number>
): StockCheck {
  const get = (sku: string): number | undefined => (stock instanceof Map ? stock.get(sku) : stock[sku]);
  const shortages: Shortage[] = [];
  const merged = new Map<string, number>();
  for (const it of items) {
    const qty = Number(it.qty);
    if (!Number.isInteger(qty) || qty <= 0) shortages.push({ sku: it.sku, requested: it.qty, available: get(it.sku) ?? 0, reason: 'invalid_qty' });
    else merged.set(it.sku, (merged.get(it.sku) || 0) + qty);
  }
  for (const [sku, qty] of merged) {
    const available = get(sku);
    if (available === undefined || available === null) shortages.push({ sku, requested: qty, available: 0, reason: 'unknown_sku' });
    else if (available < qty) shortages.push({ sku, requested: qty, available, reason: 'insufficient_stock' });
  }
  return { ok: shortages.length === 0, shortages, merged };
}

export function validateOrder(body: OrderBody | null | undefined): ValidatedOrder {
  const errors: string[] = [];
  const channel = body && body.channel;
  const allowed = ['retail', 'wholesale', 'export', 'website'];
  if (!allowed.includes(channel as string)) errors.push('channel must be one of ' + allowed.join(', '));
  const customer = typeof body?.customer === 'string' ? body.customer.trim() : '';
  if (!customer) errors.push('customer is required');
  if (customer.length > 80) errors.push('customer is too long');
  const items = Array.isArray(body?.items) ? (body?.items as unknown[]) : [];
  if (!items.length) errors.push('at least one line item is required');
  if (items.length > 20) errors.push('at most 20 line items');
  return { ok: errors.length === 0, errors, channel: channel as string | undefined, customer, items };
}
