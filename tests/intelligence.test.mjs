import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const intelSource = fs.readFileSync(path.resolve('namma bus live/intelligence.js'), 'utf8');

function makeEl(id) {
  return {
    id,
    innerHTML: '',
    textContent: '',
    style: {},
    dataset: {},
    classList: { add: () => {}, remove: () => {}, toggle: () => false, contains: () => false },
    addEventListener: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

test('intelligence.js handles non-OK HTTP responses cleanly and escapes error details', async () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'ai-fab', 'search-view', 'plan-view',
    'ai-view', 'results', 'plan-results', 'ai-content', 'ai-subtabs', 'ai-review-badge',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const context = {
    window: {},
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeEl('body'),
    },
    fetch: () => Promise.resolve({
      ok: false,
      status: 503,
      json: () => Promise.resolve({ detail: '<img src=x onerror=1>' }),
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(intelSource, context);
  context.window.NammaAI.activateAiTab('overview');
  await new Promise((r) => setTimeout(r, 20));

  assert.match(els['ai-content'].innerHTML, /Failed to load fleet summary:/);
  assert.ok(!els['ai-content'].innerHTML.includes('<img src=x'));
  assert.match(els['ai-content'].innerHTML, /&lt;img src=x onerror=1&gt;/);
});

test('intelligence.js quota tab guards daily_limit = 0 without NaN', async () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'ai-fab', 'search-view', 'plan-view',
    'ai-view', 'results', 'plan-results', 'ai-content', 'ai-subtabs', 'ai-review-badge',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const context = {
    window: {},
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeEl('body'),
    },
    fetch: (url) => {
      if (url === '/api/ai/usage') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            daily_limit: 0, remaining_today: 0, requests_today: 0,
            total_cache_hits: 0, cache_hit_ratio: 0, requests_this_minute: 0,
            minute_limit: 10, total_requests: 0, total_errors: 0,
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          status: 'ok', configured_model: 'openrouter/free',
          cache_backend: 'memory', redis_connected: false,
          request_timeout_seconds: 10, cache_ttl_seconds: 600,
        }),
      });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(intelSource, context);
  context.window.NammaAI.activateAiTab('quota');
  await new Promise((r) => setTimeout(r, 20));

  assert.ok(!els['ai-content'].innerHTML.includes('NaN'));
  assert.match(els['ai-content'].innerHTML, /width:0%/);
});

test('intelligence.js overview tab handles missing category_breakdown and non-positive totals safely', async () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'ai-fab', 'search-view', 'plan-view',
    'ai-view', 'results', 'plan-results', 'ai-content', 'ai-subtabs', 'ai-review-badge',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const context = {
    window: {},
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeEl('body'),
    },
    fetch: (url) => {
      if (url === '/api/ai/vehicles/summary') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            total_active_vehicles: -5,
            classified_count: 1,
            unclassified_count: 0,
            category_breakdown: null,
          }),
        });
      }
      if (url === '/api/ai/usage') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ requests_today: 0, daily_limit: 100 }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ items: [] }) });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(intelSource, context);
  context.window.NammaAI.activateAiTab('overview');
  await new Promise((r) => setTimeout(r, 20));

  assert.ok(!els['ai-content'].innerHTML.includes('NaN'));
  assert.match(els['ai-content'].innerHTML, /Regular/);
});
