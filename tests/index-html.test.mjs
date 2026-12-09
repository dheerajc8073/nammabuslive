import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const appDir = path.resolve('namma bus live');
const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');

test('index.html links existing favicons and local scripts', () => {
  assert.match(html, /<link rel="icon" href="favicon\.svg"/);
  assert.match(html, /<link rel="icon" href="favicon\.ico"/);
  assert.ok(fs.existsSync(path.join(appDir, 'favicon.svg')));
  assert.ok(fs.existsSync(path.join(appDir, 'favicon.ico')));

  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.length > 0);
  for (const src of scripts) {
    if (/^https?:\/\//.test(src)) continue;
    assert.ok(fs.existsSync(path.join(appDir, src)), `Missing local script: ${src}`);
  }
});

test('index.html provides accessible button types, tablist roles, and form labels', () => {
  const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(buttons.length > 0);
  for (const b of buttons) {
    assert.match(b, /\btype="button"/, `Button missing explicit type="button": ${b}`);
  }
  assert.match(html, /id="panel-tabs"[^>]*role="tablist"/);
  assert.match(html, /id="tab-search"[^>]*role="tab"[^>]*aria-selected="true"/);
  assert.match(html, /id="plan-from"[^>]*aria-label="Starting stop"/);
  assert.match(html, /id="plan-to"[^>]*aria-label="Destination stop"/);
  assert.match(html, /id="plan-from-clear"[^>]*aria-label="Clear starting stop"/);
  assert.match(html, /id="plan-to-clear"[^>]*aria-label="Clear destination"/);
  assert.match(html, /id="layers-btn"[^>]*aria-controls="layer-menu"/);
});
