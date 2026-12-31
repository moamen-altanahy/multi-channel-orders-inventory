'use strict';
// The dashboard page and the star export have to agree, and both have to be reproducible.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'dashboard', 'dashboard.html');
const FACT = path.join(ROOT, 'data', 'star', 'orders.csv');

function rows() {
  return fs.readFileSync(FACT, 'utf8').trim().split('\n').slice(1).filter(Boolean).length;
}

test('the page is built from the exported fact table', () => {
  assert.ok(fs.readFileSync(PAGE, 'utf8').includes('"fact":' + rows()));
});

test('the page carries both languages and starts in English', () => {
  const html = fs.readFileSync(PAGE, 'utf8');
  assert.ok(html.includes('<html lang="en" dir="ltr">'));
  assert.ok(html.includes('العربية'));
});

test('the word demo is not in the page', () => {
  assert.ok(!/\bdemo\b/i.test(fs.readFileSync(PAGE, 'utf8')));
});

test('regenerating the page changes nothing', () => {
  const before = fs.readFileSync(PAGE, 'utf8');
  execFileSync('python3', [path.join(ROOT, 'scripts', 'make_dashboard.py')], { cwd: ROOT });
  assert.strictEqual(fs.readFileSync(PAGE, 'utf8'), before);
});
