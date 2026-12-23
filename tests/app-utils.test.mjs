import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const busmapSource = fs.readFileSync(path.resolve('namma bus live/busmap.js'), 'utf8');
const appSource = fs.readFileSync(path.resolve('namma bus live/app.js'), 'utf8');

function loadAppHelpers(opts = {}) {
  const elements = new Map();
  const makeEl = () => ({
    innerHTML: '',
    textContent: '',
    className: '',
    dataset: {},
    classList: { add: () => {}, remove: () => {}, toggle: () => false, contains: () => false },
    setAttribute: () => {},
    addEventListener: () => {},
    querySelectorAll: () => [],
    querySelector: () => null,
    appendChild: () => {},
    insertBefore: () => {},
    insertAdjacentHTML: () => {},
    closest: () => null,
    style: {},
  });
  const doc = {
    getElementById: (id) => {
      if (!elements.has(id)) elements.set(id, makeEl());
      return elements.get(id);
    },
    createElement: () => makeEl(),
    body: makeEl(),
    documentElement: { style: { setProperty: () => {} } },
    addEventListener: () => {},
    dispatchEvent: () => {},
    querySelectorAll: () => [],
  };
  const fakeMap = {
    addControl: () => {},
    on: () => {},
    once: () => {},
    getContainer: () => ({ addEventListener: () => {}, querySelector: () => null }),
    getPitch: () => 0,
    setPaintProperty: () => {},
    setLayoutProperty: () => {},
    getLayer: () => null,
    getSource: () => null,
    resize: () => {},
    flyTo: () => {},
    fitBounds: () => {},
  };
  const context = {
    window: { innerWidth: 1280, devicePixelRatio: 1 },
    document: doc,
    navigator: { userAgent: 'Mozilla/5.0', hardwareConcurrency: 8 },
    location: { search: '' },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem: () => {} },
    fetch: opts.fetch || (() => Promise.resolve({ ok: false })),
    maplibregl: {
      Map: function () { return fakeMap; },
      AttributionControl: function () {},
      NavigationControl: function () {},
      Marker: function () { return { setLngLat: () => ({ addTo: () => ({ remove: () => {} }) }) }; },
      LngLatBounds: function () { return { extend: () => {} }; },
    },
    BUSCABLES: { create: () => ({ layers: [] }) },
    Event: function (t) { this.type = t; },
    URLSearchParams,
    setTimeout: () => 0,
    clearTimeout: () => {},
    Map,
    Set,
    Date,
    Math,
  };
  context.window.document = doc;
  vm.runInNewContext(
    `${busmapSource}\n${appSource}\nthis.appTest = {
      parseRoutes, BMTC_FAM, tagHTML, safeHref, escHtml,
      tierIcon, tierChips, timingsHTML, paintTimings, renderStops, selectRoute, closeCard,
      getEl: (id) => document.getElementById(id),
      setTimings: (v) => { TIMINGS = v; },
      setRouteStops: (v) => { ROUTE_STOPS = v; },
    };`,
    context,
  );
  return context.appTest;
}

test('app.js parseRoutes parses JSON arrays and comma-delimited strings', () => {
  const { parseRoutes } = loadAppHelpers();
  assert.deepEqual(Array.from(parseRoutes('["335E", "500-D"]')), ['335E', '500-D']);
  assert.deepEqual(Array.from(parseRoutes('KIA-9, MF-1, 335E')), ['KIA-9', 'MF-1', '335E']);
  assert.deepEqual(Array.from(parseRoutes(['500-D', ' '])), ['500-D']);
  assert.deepEqual(Array.from(parseRoutes([null, undefined, ' 335E ', ''])), ['335E']);
  assert.deepEqual(Array.from(parseRoutes('[null, "KIA-9", null]')), ['KIA-9']);
});

test('app.js BMTC_FAM maps route numbers to service families', () => {
  const { BMTC_FAM } = loadAppHelpers();
  assert.equal(BMTC_FAM.key('KIA-9'), 'kia');
  assert.equal(BMTC_FAM.key('MF-1'), 'feeder');
  assert.equal(BMTC_FAM.key('V-335E'), 'vajra');
  assert.equal(BMTC_FAM.key('D12'), 'depot');
  assert.equal(BMTC_FAM.key('500-D'), 'regular');
});

test('app.js tagHTML and safeHref sanitize special characters and unsafe URLs', () => {
  const { tagHTML, safeHref } = loadAppHelpers();
  const tag = tagHTML('<335E> (2)', 'regular');
  assert.ok(!tag.includes('<335E>'));
  assert.match(tag, /&lt;335E&gt;<span class="vsuffix">\(2\)<\/span>/);
  assert.equal(safeHref('https://bmtc.example.com/info?a=1&b=2'), 'https://bmtc.example.com/info?a=1&amp;b=2');
  assert.equal(safeHref('javascript:alert(1)'), '');
  assert.equal(safeHref('https://user:pass@evil.example/'), '');
  assert.equal(safeHref('https://bmtc.example.com/path with spaces'), '');
});

test('app.js tierIcon, tierChips, timingsHTML, and selectRoute guard prototype keys and escape HTML', () => {
  const { tierIcon, tierChips, timingsHTML, selectRoute, setTimings } = loadAppHelpers();

  // Prototype keys must not resolve to Object.prototype methods or throw
  assert.doesNotThrow(() => selectRoute('toString'));
  assert.doesNotThrow(() => selectRoute('constructor'));
  assert.match(tierIcon('toString'), /<svg /);

  const chips = tierChips({ '<img src=x onerror=1>': 4, toString: 2 });
  assert.ok(!chips.includes('<img src=x'));
  assert.match(chips, /&lt;img src=x onerror=1&gt;/);

  setTimings({
    bad: null,
    W1A: {
      first: '<b>05:00</b>',
      last: '22:00',
      freq: '10m',
      trips: 50,
      tiers: { '<script>': 1 },
      hours: Array(24).fill(2),
      src: 'gtfs',
      gtfs: { trips: 50, first: '05:00', last: '22:00' },
    },
  });
  assert.match(timingsHTML('toString', 'constructor'), /Timetable data is out of date|No timetable is published/);
  const rendered = timingsHTML('W1A', '335E');
  assert.ok(!rendered.includes('<b>05:00</b>'));
  assert.ok(!rendered.includes('<script>'));
  assert.match(rendered, /&lt;b&gt;05:00&lt;\/b&gt;/);
  assert.match(rendered, /&lt;script&gt;/);
});

test('app.js paintTimings and renderStops drop stale async responses on rapid switches', async () => {
  let resolveTimings;
  let timingsCalls = 0;
  let resolveStops;
  let stopsCalls = 0;
  const app = loadAppHelpers({
    fetch: (url) => {
      if (url.startsWith('data/timings.json')) {
        timingsCalls++;
        if (timingsCalls === 1) {
          return new Promise((r) => { resolveTimings = r; });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            W1A: { first: '04:15', last: '22:15', freq: '15m', trips: 20, hours: Array(24).fill(1) },
            W2A: { first: '06:45', last: '21:45', freq: '20m', trips: 15, hours: Array(24).fill(1) },
          }),
        });
      }
      if (url.startsWith('data/route_stops.json')) {
        stopsCalls++;
        if (stopsCalls === 1) {
          return new Promise((r) => { resolveStops = r; });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            W1A: { d: [{ o: 'Majestic', e: 'Whitefield', s: [['S1', 'Old Stop', 12.97, 77.57]] }] },
            W2A: { d: [{ o: 'Hebbal', e: 'Silk Board', s: [['S2', 'New Stop', 13.03, 77.59]] }] },
          }),
        });
      }
      return Promise.resolve({ ok: false });
    },
  });

  // Rapidly switch timings from W1A (slow) to W2A (fast)
  app.paintTimings('W1A', '335E');
  app.paintTimings('W2A', '500-D');
  await new Promise((r) => setTimeout(r, 15));
  assert.match(app.getEl('timings-box').innerHTML, /06:45/);

  resolveTimings({
    ok: true,
    json: () => Promise.resolve({
      W1A: { first: '04:15', last: '22:15', freq: '15m', trips: 20, hours: Array(24).fill(1) },
      W2A: { first: '06:45', last: '21:45', freq: '20m', trips: 15, hours: Array(24).fill(1) },
    }),
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.match(app.getEl('timings-box').innerHTML, /06:45/);
  assert.ok(!app.getEl('timings-box').innerHTML.includes('04:15'));

  // Rapidly switch stop diagrams from W1A (slow) to W2A (fast)
  app.renderStops('335E', { code: 'W1A', works: [] });
  app.renderStops('500-D', { code: 'W2A', works: [] });
  await new Promise((r) => setTimeout(r, 15));
  assert.match(app.getEl('stops-wrap').innerHTML, /New Stop/);

  resolveStops({
    ok: true,
    json: () => Promise.resolve({
      W1A: { d: [{ o: 'Majestic', e: 'Whitefield', s: [['S1', 'Old Stop', 12.97, 77.57]] }] },
      W2A: { d: [{ o: 'Hebbal', e: 'Silk Board', s: [['S2', 'New Stop', 13.03, 77.59]] }] },
    }),
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.match(app.getEl('stops-wrap').innerHTML, /New Stop/);
  assert.ok(!app.getEl('stops-wrap').innerHTML.includes('Old Stop'));
});
