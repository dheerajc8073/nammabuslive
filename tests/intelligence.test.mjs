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

test('intelligence.js drops stale tab and vehicle intelligence responses on rapid switching', async () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'ai-fab', 'search-view', 'plan-view',
    'ai-view', 'results', 'plan-results', 'ai-content', 'ai-subtabs', 'ai-review-badge',
    'card', 'lv-busfacts',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const intelBox = makeEl('lv-ai-intel');
  els['lv-busfacts'].after = (node) => {
    node.querySelector = () => null;
    els['lv-ai-intel'] = node;
  };

  let resolveSlowOverview;
  let resolveSlowVehicle;
  const context = {
    window: {},
    document: {
      getElementById: (id) => els[id] || null,
      createElement: () => ({ ...intelBox }),
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeEl('body'),
    },
    fetch: (url) => {
      if (url === '/api/ai/vehicles/summary') {
        return new Promise((r) => { resolveSlowOverview = r; });
      }
      if (url === '/api/ai/usage') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            daily_limit: 100, remaining_today: 75, requests_today: 25,
            total_cache_hits: 5, cache_hit_ratio: 0.5, requests_this_minute: 1,
            minute_limit: 10, total_requests: 25, total_errors: 0,
          }),
        });
      }
      if (url === '/api/ai/health') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            status: 'ok', configured_model: 'openrouter/free',
            cache_backend: 'memory', redis_connected: false,
            request_timeout_seconds: 10, cache_ttl_seconds: 600,
          }),
        });
      }
      if (url === '/api/ai/vehicles/KA01-OLD') {
        return new Promise((r) => { resolveSlowVehicle = r; });
      }
      if (url === '/api/ai/vehicles/KA01-NEW') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            classification_status: 'verified',
            confidence_score: 0.95,
            suggested_category: 'electric',
            evidence: ['New vehicle evidence'],
          }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ items: [] }) });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(intelSource, context);

  // Switch from overview (slow) to quota (fast)
  context.window.NammaAI.activateAiTab('overview');
  context.window.NammaAI.switchSubTab('quota');
  await new Promise((r) => setTimeout(r, 15));
  assert.match(els['ai-content'].innerHTML, /Daily Free-Tier Quota/);

  resolveSlowOverview({
    ok: true,
    json: () => Promise.resolve({ total_active_vehicles: 999, category_breakdown: {} }),
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.match(els['ai-content'].innerHTML, /Daily Free-Tier Quota/);
  assert.ok(!els['ai-content'].innerHTML.includes('Fleet Category Distribution'));

  // Rapidly inspect KA01-OLD (slow) then KA01-NEW (fast)
  context.window.NammaAI.renderVehicleAIIntelligence('KA01-OLD');
  context.window.NammaAI.renderVehicleAIIntelligence('KA01-NEW');
  await new Promise((r) => setTimeout(r, 15));
  assert.match(els['lv-ai-intel'].innerHTML, /New vehicle evidence/);

  resolveSlowVehicle({
    ok: true,
    json: () => Promise.resolve({
      classification_status: 'pending',
      confidence_score: 0.2,
      suggested_category: 'regular',
      evidence: ['Stale vehicle evidence'],
    }),
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.match(els['lv-ai-intel'].innerHTML, /New vehicle evidence/);
  assert.ok(!els['lv-ai-intel'].innerHTML.includes('Stale vehicle evidence'));
});

test('intelligence.js clamps quota bar percentages and handles malformed audit history payloads', async () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'ai-fab', 'search-view', 'plan-view',
    'ai-view', 'results', 'plan-results', 'ai-content', 'ai-subtabs', 'ai-review-badge',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  let auditPayload = null;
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
            daily_limit: 50,
            remaining_today: 'bad',
            cache_hit_ratio: 2.5,
          }),
        });
      }
      if (url === '/api/ai/health') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ status: 'ok' }),
        });
      }
      if (url.startsWith('/api/ai/vehicles/audit-trail')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(auditPayload),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(intelSource, context);
  context.window.NammaAI.activateAiTab('quota');
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(!els['ai-content'].innerHTML.includes('NaN'));
  assert.match(els['ai-content'].innerHTML, /width:100%/);
  assert.match(els['ai-content'].innerHTML, /100%<\/b> instant|100%<\/b>/);

  // Non-array audit payload falls back cleanly to empty state
  auditPayload = { unexpected: true };
  context.window.NammaAI.switchSubTab('history');
  await new Promise((r) => setTimeout(r, 15));
  assert.match(els['ai-content'].innerHTML, /No Audit Records Yet/);

  // Invalid timestamp falls back to 'Recent' instead of 'Invalid Date'
  auditPayload = [{ vehicle_id: 'KA01-1', action: 'approve', suggested_category: 'vajra', timestamp: 'not-a-number' }];
  context.window.NammaAI.switchSubTab('history');
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(!els['ai-content'].innerHTML.includes('Invalid Date'));
  assert.match(els['ai-content'].innerHTML, /Recent/);
});
