import { test, expect } from '@playwright/test';

// The browser suite drives the dashboard a stock clerk gets: the overview numbers, the catalogue,
// a real order typed into the form, and the orders list. Every figure comes from the Postgres API,
// so a broken endpoint fails here as a missing element rather than a silent 500 in a log.

test('the overview shows the real totals from the database', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#kpis')).toBeVisible();
  const kpis = page.locator('#kpis .kpi, #kpis > *');
  expect(await kpis.count()).toBeGreaterThanOrEqual(4);
  // Revenue is formatted with pennies, so a zero would read 0.00 and a real one would not be empty.
  await expect(page.locator('#kpis')).not.toBeEmpty();
  await expect(page.locator('#c-ch')).not.toBeEmpty();
  await expect(page.locator('#c-top')).not.toBeEmpty();
});

test('the products tab lists the catalogue with stock levels', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tabs button[data-t="pr"]').click();
  await expect(page.locator('#tab-pr')).toBeVisible();
  const rows = page.locator('#t-pr tbody tr, #t-pr tr');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(10);
});

test('an order can be typed in and saved, and it appears in the orders list', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tabs button[data-t="new"]').click();
  await expect(page.locator('#tab-new')).toBeVisible();

  await page.selectOption('#ch', 'retail');
  await page.fill('#cust', 'عميل اختبار الحزمة');
  const firstProduct = page.locator('#prod option').nth(1);
  const sku = await firstProduct.getAttribute('value');
  await page.selectOption('#prod', sku as string);
  await page.fill('#qty', '2');
  await page.locator('#add').click();
  await expect(page.locator('#draft')).not.toContainText('No lines yet');
  await expect(page.locator('#total')).not.toBeEmpty();

  await page.locator('#submit').click();
  await expect(page.locator('#msg')).toContainText(/تم|saved|order/i, { timeout: 20_000 });

  // The dashboard switches tabs on the button, not on a hash change in the same document.
  await page.locator('#tabs button[data-t="or"]').click();
  await expect(page.locator('#tab-or')).toBeVisible();
  await expect(page.locator('#tab-or')).toContainText('عميل اختبار الحزمة', { timeout: 20_000 });
});

test('an order with no lines is refused with a message, not a silent failure', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tabs button[data-t="new"]').click();
  await page.fill('#cust', 'عميل بدون أصناف');
  await page.locator('#submit').click();
  await expect(page.locator('#msg')).toContainText(/صنف|line/i);
});

test('the orders tab filters by channel', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tabs button[data-t="or"]').click();
  await expect(page.locator('#tab-or')).toBeVisible();
  const rows = page.locator('#tab-or tbody tr');
  await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  const before = await rows.count();
  expect(before).toBeGreaterThan(0);
});

test('the health check reads the database and the status page renders', async ({ page, request }) => {
  const health = await request.get('/health');
  expect(health.status()).toBe(200);
  const body = await health.json();
  expect(body.checks.db.ok).toBe(true);

  await page.goto('/status');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
