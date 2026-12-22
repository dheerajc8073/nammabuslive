import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const journeySource = fs.readFileSync(path.resolve('namma bus live/journey.js'), 'utf8');

function makeElement(id) {
  const listeners = new Map();
  const classes = new Set();
  return {
    id,
    value: '',
    innerHTML: '',
    style: {},
    dataset: {},
    focused: false,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    click() { this.trigger('click', { stopPropagation: () => {} }); },
    focus() { this.focused = true; },
    trigger(ev, e = {}) {
      for (const fn of listeners.get(ev) || []) fn(e);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

test('journey.js wires clear buttons and renders inline validation instead of alert', () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'search-view', 'plan-view', 'ai-view',
    'results', 'plan-results', 'plan-from', 'plan-to', 'plan-from-clear',
    'plan-to-clear', 'plan-submit-btn', 'card-close',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeElement(id)]));
  let alertCalled = false;

  const context = {
    window: {},
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeElement('body'),
    },
    alert: () => { alertCalled = true; },
    fetch: () => Promise.resolve({ ok: false }),
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(journeySource, context);

  // Empty submit shows inline hint without calling alert()
  els['plan-submit-btn'].click();
  assert.equal(alertCalled, false);
  assert.match(els['plan-results'].innerHTML, /Please enter both origin and destination/);

  // Typing shows clear button; clicking clear resets value and hides button
  els['plan-from'].value = 'Majestic';
  els['plan-from'].trigger('input');
  assert.equal(els['plan-from-clear'].style.display, 'flex');

  els['plan-from-clear'].click();
  assert.equal(els['plan-from'].value, '');
  assert.equal(els['plan-from-clear'].style.display, 'none');
  assert.equal(els['plan-from'].focused, true);
});

test('journey.js sanitizes malformed route colors and non-finite metrics on render', async () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'search-view', 'plan-view', 'ai-view',
    'results', 'plan-results', 'plan-from', 'plan-to', 'plan-from-clear',
    'plan-to-clear', 'plan-submit-btn', 'card-close',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeElement(id)]));
  els['plan-from'].value = 'Majestic';
  els['plan-to'].value = 'Indiranagar';

  const context = {
    window: {},
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeElement('body'),
    },
    alert: () => {},
    fetch: (url) => {
      if (String(url).includes('/journey/plan')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            itineraries: [{
              duration: Number.NaN,
              transfers: -1,
              walk_distance: Number.NaN,
              start_time: 1700000000000,
              end_time: 1700000600000,
              legs: [{
                mode: 'BUS',
                route: { short_name: '500D', color: 'red;position:fixed' },
              }],
            }],
          }),
        });
      }
      return Promise.resolve({ ok: false });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(journeySource, context);
  els['plan-submit-btn'].click();
  await new Promise((r) => setTimeout(r, 20));

  assert.match(els['plan-results'].innerHTML, /background:#2563eb/);
  assert.doesNotMatch(els['plan-results'].innerHTML, /position:fixed/);
  assert.match(els['plan-results'].innerHTML, /Direct route/);
});

test('journey.js sanitizes detail card, guards invalid coords/timestamps, and drops stale plan responses', async () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'search-view', 'plan-view', 'ai-view',
    'results', 'plan-results', 'plan-from', 'plan-to', 'plan-from-clear',
    'plan-to-clear', 'plan-submit-btn', 'card', 'card-title', 'card-sub',
    'card-body', 'card-close',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeElement(id)]));
  const extendedPts = [];
  const markerCoords = [];
  let sourceData = null;

  const fakeMap = {
    getSource: (id) => (id === 'journey-lines' ? { setData: (d) => { sourceData = d; } } : null),
    addSource: () => {},
    addLayer: () => {},
    fitBounds: () => {},
  };

  class FakeBounds {
    extend(pt) { extendedPts.push(pt); }
    isEmpty() { return extendedPts.length === 0; }
  }
  class FakeMarker {
    setLngLat(ll) { markerCoords.push(ll); return this; }
    addTo() { return this; }
    remove() {}
  }

  let resolveFirstPlan;
  let planCallCount = 0;
  const context = {
    window: { map: fakeMap },
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeElement('body'),
    },
    BUSMAP: {
      pinEl: () => ({}),
      fitPad: () => 20,
    },
    maplibregl: {
      LngLatBounds: FakeBounds,
      Marker: FakeMarker,
    },
    alert: () => {},
    fetch: (url) => {
      if (String(url).includes('/journey/stops')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      }
      if (String(url).includes('/journey/plan')) {
        planCallCount++;
        if (planCallCount === 1) {
          return new Promise((resolve) => { resolveFirstPlan = resolve; });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            itineraries: [{
              summary: '500D',
              duration: Number.NaN,
              transfers: -2,
              walk_distance: Number.NaN,
              start_time: Number.NaN,
              end_time: undefined,
              legs: [
                {
                  mode: 'BUS',
                  duration: Number.NaN,
                  distance: Number.NaN,
                  transfer_wait_duration: Number.NaN,
                  coordinates: [[77.57, 12.97], [77.58, Number.NaN], [77.59, 12.98]],
                  from_place: null,
                  to_place: { name: 'Silk Board', lat: 12.917, lon: 77.623 },
                  route: { short_name: '500D', agency_name: 'BMTC', color: 'red;position:fixed' },
                  live_vehicle: { vehicle_id: 'KA01F1234', speed_kmh: Number.NaN, delay_text: 'On time' },
                },
                {
                  mode: 'WALK',
                  duration: 120,
                  distance: 150,
                  from_place: { name: 'Silk Board' },
                  to_place: { name: 'HSR', lat: 12.91, lon: Number.NaN },
                  coordinates: [[77.623, 12.917]],
                },
              ],
            }],
          }),
        });
      }
      return Promise.resolve({ ok: false });
    },
    setTimeout,
    clearTimeout,
    console,
  };

  vm.runInNewContext(journeySource, context);

  // Trigger first (slow) plan request, then supersede it with a second request
  els['plan-from'].value = 'Majestic';
  els['plan-to'].value = 'Whitefield';
  els['plan-submit-btn'].click();
  await new Promise((r) => setTimeout(r, 15));

  els['plan-to'].value = 'Silk Board';
  els['plan-submit-btn'].click();
  await new Promise((r) => setTimeout(r, 30));

  // Verify the second request rendered and sanitized detail card + map coords
  assert.ok(sourceData && sourceData.features.length === 1);
  assert.equal(sourceData.features[0].properties.color, '#2563eb');
  assert.deepEqual(
    JSON.parse(JSON.stringify(sourceData.features[0].geometry.coordinates)),
    [[77.57, 12.97], [77.59, 12.98]],
  );
  assert.ok(extendedPts.every((pt) => Number.isFinite(pt[0]) && Number.isFinite(pt[1])));
  assert.deepEqual(JSON.parse(JSON.stringify(markerCoords)), [[77.623, 12.917]]);
  assert.match(els['card-body'].innerHTML, /background:#2563eb/);
  assert.doesNotMatch(els['card-body'].innerHTML, /position:fixed/);
  assert.doesNotMatch(els['card-title'].innerHTML, /NaN/);
  assert.doesNotMatch(els['card-sub'].innerHTML, /NaN/);
  assert.doesNotMatch(els['card-body'].innerHTML, /NaN/);
  assert.match(els['card-body'].innerHTML, /Board at Origin/);

  // Now resolve the stale first request; it must NOT overwrite the newer plan results
  const renderedHtmlBeforeStale = els['plan-results'].innerHTML;
  resolveFirstPlan({
    ok: true,
    json: () => Promise.resolve({
      itineraries: [{ summary: 'STALE_ROUTE', duration: 600, transfers: 0, walk_distance: 0, legs: [] }],
    }),
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(els['plan-results'].innerHTML, renderedHtmlBeforeStale);
  assert.doesNotMatch(els['card-sub'].innerHTML, /STALE_ROUTE/);

  // Switching to Search tab while a plan request is pending also ignores late completion
  planCallCount = 0;
  els['plan-submit-btn'].click();
  await new Promise((r) => setTimeout(r, 15));
  els['tab-search'].click();
  resolveFirstPlan({
    ok: true,
    json: () => Promise.resolve({
      itineraries: [{ summary: 'AFTER_TAB_SWITCH', duration: 600, transfers: 0, walk_distance: 0, legs: [] }],
    }),
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.doesNotMatch(els['plan-results'].innerHTML, /AFTER_TAB_SWITCH/);
});
