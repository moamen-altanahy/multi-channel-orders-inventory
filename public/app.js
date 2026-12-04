/* Multi-channel orders and inventory. All numbers come from the Postgres API. */
const $ = K.$, S = { lang: K.lang, products: [], stats: null, orders: [], draft: [], chFilter: 'all', tab: 'ov' };
const money = v => K.fmt(v, 2) + ' £';
const T = (ar, en) => (K.lang === 'ar' ? ar : en);
const CH = { retail: T('تجزئة', 'Retail'), wholesale: T('جملة', 'Wholesale'), export: T('تصدير', 'Export'), website: T('موقع', 'Website') };

async function api(path, opts) {
  const r = await fetch(path, opts);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error || r.statusText), { body, status: r.status });
  return body;
}

function showTab(id) {
  S.tab = id;
  ['ov', 'pr', 'new', 'or'].forEach(t => { $('#tab-' + t).hidden = t !== id; });
  K.$$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === id));
  history.replaceState(null, '', '#' + id);
}

function renderOverview() {
  const s = S.stats;
  if (!s) return;
  $('#kpis').replaceChildren(
    K.kpi({ ar: 'الطلبات', en: 'Orders' }, K.fmt(s.totals.orders), { ar: 'من قاعدة البيانات', en: 'in the database' }),
    K.kpi({ ar: 'الإيراد', en: 'Revenue' }, money(s.totals.revenue), { ar: 'مجموع الفواتير', en: 'sum of orders' }),
    K.kpi({ ar: 'الوحدات المباعة', en: 'Units sold' }, K.fmt(s.totals.units), { ar: 'قطعة', en: 'items' }),
    K.kpi({ ar: 'مخزون منخفض', en: 'Low stock' }, K.fmt(s.lowStock), { ar: 'منتج عند حد الطلب', en: 'at reorder level' })
  );
  K.bars($('#c-ch'), s.byChannel.map((r, i) => ({ label: CH[r.channel] || r.channel, value: r.revenue, color: K.COL[i % 6] })), { fmt: money });
  K.bars($('#c-top'), s.topProducts.map(p => ({ label: p.name.slice(0, 34), value: p.units })), { fmt: K.fmt });
}

function renderProducts() {
  const rows = S.products;
  K.table($('#t-pr'), [
    { h: { ar: 'المنتج', en: 'Product' }, k: 'name' },
    { h: { ar: 'الكود', en: 'SKU' }, k: 'sku' },
    { h: { ar: 'السعر', en: 'Price' }, k: 'price', n: 1, f: v => money(v) },
    { h: { ar: 'المخزون', en: 'Stock' }, k: 'stock', n: 1, f: (v, r) => K.fmt(v) + (r.low ? ' ⚠' : '') },
    { h: { ar: 'حد الطلب', en: 'Reorder at' }, k: 'reorderLevel', n: 1, f: v => K.fmt(v) },
  ], rows, { sort: 3, file: 'stock.csv', pageSize: 12 });
}

function fillProductSelect() {
  const sel = $('#prod');
  sel.replaceChildren(...S.products.map(p => {
    const o = document.createElement('option');
    o.value = p.sku;
    o.textContent = `${p.name.slice(0, 40)} · ${K.fmt(p.stock)}`;
    return o;
  }));
}

function renderDraft() {
  const box = $('#draft');
  if (!S.draft.length) { box.innerHTML = '<div class="note">' + T('لا توجد أصناف بعد', 'No lines yet') + '</div>'; }
  else {
    box.replaceChildren(...S.draft.map((l, i) => {
      const row = document.createElement('div');
      row.className = 'li';
      row.innerHTML = `<span>${l.name.slice(0, 34)} × ${l.qty}</span><span>${money(l.qty * l.price)} <button class="btn d" data-i="${i}" style="padding:2px 6px">✕</button></span>`;
      return row;
    }));
    box.querySelectorAll('button[data-i]').forEach(b => b.addEventListener('click', () => { S.draft.splice(Number(b.dataset.i), 1); renderDraft(); }));
  }
  const total = S.draft.reduce((s, l) => s + l.qty * l.price, 0);
  $('#total').textContent = T('الإجمالي: ', 'Total: ') + money(total);
}

async function submitOrder() {
  const msg = $('#msg');
  msg.className = '';
  msg.textContent = '';
  const customer = $('#cust').value.trim();
  if (!customer) { msg.className = 'msg err'; msg.textContent = T('اكتب اسم العميل', 'Enter a customer name'); return; }
  if (!S.draft.length) { msg.className = 'msg err'; msg.textContent = T('أضف صنفًا واحدًا على الأقل', 'Add at least one line'); return; }
  const btn = $('#submit');
  btn.disabled = true;
  try {
    const body = { channel: $('#ch').value, customer, items: S.draft.map(l => ({ sku: l.sku, qty: l.qty })) };
    const out = await api('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    msg.className = 'msg ok';
    msg.textContent = T(`تم حفظ الطلب #${out.order.id} في قاعدة البيانات · ${money(out.order.total)}`,
      `Order #${out.order.id} saved to the database · ${money(out.order.total)}`);
    S.draft = [];
    $('#cust').value = '';
    renderDraft();
    await refresh();
  } catch (e) {
    msg.className = 'msg err';
    if (e.status === 409) {
      msg.textContent = T('المخزون لا يكفي: ', 'Not enough stock: ') + e.body.shortages.map(s => `${s.sku} (${s.available})`).join(', ');
    } else {
      msg.textContent = T('فشل الحفظ: ', 'Save failed: ') + (e.body.errors ? e.body.errors.join('; ') : e.message);
    }
  } finally {
    btn.disabled = false;
  }
}

function renderOrders() {
  const rows = S.orders;
  K.table($('#t-or'), [
    { h: { ar: '#', en: '#' }, k: 'id', n: 1, f: v => '#' + v },
    { h: { ar: 'القناة', en: 'Channel' }, k: 'channel', f: v => CH[v] || v },
    { h: { ar: 'العميل', en: 'Customer' }, k: 'customer' },
    { h: { ar: 'التاريخ', en: 'Date' }, k: 'orderedAt', f: v => String(v).slice(0, 10) },
    { h: { ar: 'أصناف', en: 'Lines' }, k: 'lines', n: 1, f: v => K.fmt(v) },
    { h: { ar: 'وحدات', en: 'Units' }, k: 'units', n: 1, f: v => K.fmt(v) },
    { h: { ar: 'الإجمالي', en: 'Total' }, k: 'total', n: 1, f: v => money(v) },
    { h: { ar: 'المصدر', en: 'Source' }, k: 'source', f: v => v === 'dataset' ? T('فاتورة أصلية', 'Real invoice') : T('هذا التطبيق', 'This app') },
  ], rows, { sort: 3, file: 'orders.csv', pageSize: 12 });
}

async function refresh() {
  const [st, pr, or] = await Promise.all([api('/api/stats'), api('/api/products'), api('/api/orders?limit=200&channel=' + S.chFilter)]);
  S.stats = st; S.products = pr.products; S.orders = or.orders;
  renderOverview(); renderProducts(); fillProductSelect(); renderOrders();
  if (!S.draft.length) renderDraft();
}

function boot() {
  $('#lang').textContent = K.lang === 'ar' ? 'English' : 'العربية';
  K.i18n();
  K.$$('#tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.t)));
  $('#lang').addEventListener('click', () => { K.setLang(K.lang === 'ar' ? 'en' : 'ar'); location.reload(); });
  $('#add').addEventListener('click', () => {
    const sku = $('#prod').value;
    const p = S.products.find(x => x.sku === sku);
    const qty = Math.max(1, parseInt($('#qty').value, 10) || 1);
    if (!p) return;
    const ex = S.draft.find(l => l.sku === sku);
    if (ex) ex.qty += qty; else S.draft.push({ sku, name: p.name, qty, price: p.price });
    $('#qty').value = 1;
    renderDraft();
  });
  $('#submit').addEventListener('click', submitOrder);
  $('#low').addEventListener('change', e => {
    const all = S.products;
    const rows = e.target.checked ? all.filter(p => p.low) : all;
    if (!e.target.checked) { renderProducts(); return; }
    K.table($('#t-pr'), [
      { h: { ar: 'المنتج', en: 'Product' }, k: 'name' },
      { h: { ar: 'الكود', en: 'SKU' }, k: 'sku' },
      { h: { ar: 'المخزون', en: 'Stock' }, k: 'stock', n: 1, f: v => K.fmt(v) },
      { h: { ar: 'حد الطلب', en: 'Reorder at' }, k: 'reorderLevel', n: 1, f: v => K.fmt(v) },
    ], rows, { sort: 2, file: 'low-stock.csv', pageSize: 12 });
  });
  $('#fch').addEventListener('change', async e => {
    S.chFilter = e.target.value;
    const or = await api('/api/orders?limit=200&channel=' + S.chFilter);
    S.orders = or.orders;
    renderOrders();
  });
  $('#q').addEventListener('input', e => {
    const s = e.target.value.toLowerCase();
    const rows = S.products.filter(p => p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s));
    K.table($('#t-pr'), [
      { h: { ar: 'المنتج', en: 'Product' }, k: 'name' },
      { h: { ar: 'الكود', en: 'SKU' }, k: 'sku' },
      { h: { ar: 'السعر', en: 'Price' }, k: 'price', n: 1, f: v => money(v) },
      { h: { ar: 'المخزون', en: 'Stock' }, k: 'stock', n: 1, f: v => K.fmt(v) },
    ], rows, { sort: 2, file: 'search.csv', pageSize: 12 });
  });
  K.onLang(() => { renderOverview(); renderDraft(); });
  const start = (location.hash || '#ov').slice(1);
  showTab(['ov', 'pr', 'new', 'or'].includes(start) ? start : 'ov');
  renderDraft();
  refresh().catch(e => {
    $('#kpis').innerHTML = '<div class="card">' + T('تعذر تحميل البيانات: ', 'Could not load data: ') + e.message + '</div>';
  });
}
document.addEventListener('DOMContentLoaded', boot);
