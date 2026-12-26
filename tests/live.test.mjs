import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const liveSource = fs.readFileSync(path.resolve('namma bus live/live.js'), 'utf8');

function makeEl(id = '') {
  const listeners = new Map();
  const children = [];
  const classes = new Set();
  return {
    id,
    value: '',
    innerHTML: '',
    textContent: '',
    className: '',
    style: { setProperty() {} },
    dataset: {},
    classList: {
      toggle(c, f) {
        if (f === undefined) { if (classes.has(c)) { classes.delete(c); return false; } classes.add(c); return true; }
        if (f) classes.add(c); else classes.delete(c);
        return Boolean(f);
      },
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    setAttribute() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, ev = {}) {
      for (const fn of listeners.get(type) || []) fn(ev);
    },
    after() {},
    prepend(el) { children.unshift(el); },
    appendChild(el) { children.push(el); },
    insertAdjacentHTML() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    remove() {},
    getBoundingClientRect: () => ({ left: 0, right: 400, top: 0, bottom: 800, width: 400, height: 800 }),
  };
}

test('live.js escapes untrusted bus card fields and handles nullish flags safely', () => {
  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeEl(id));
    return els.get(id);
  };

  let fetchedFeed = null;
  const context = {
    Math, Number, String, Boolean, Array, Object, Set, Map, Date, JSON, Promise, RegExp,
    encodeURIComponent,
    URLSearchParams,
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: () => 1,
    location: { search: '', pathname: '/' },
    history: { replaceState() {} },
    matchMedia: () => ({ matches: false }),
    navigator: { hardwareConcurrency: 8 },
    localStorage: { getItem: () => '0', setItem() {} },
    Audio: class { addEventListener() {} play() { return Promise.resolve(); } },
    fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) }),
    document: {
      body: makeEl('body'),
      head: makeEl('head'),
      hidden: false,
      createElement: (tag) => makeEl(tag),
      addEventListener() {},
    },
    $: getEl,
    BUSMAP: {
      escHtml: (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
      hashColor: () => '#2563eb',
    },
    BUSART: {
      L: { sarige: { key: '#2a62b8' }, astra: { key: '#12a4a0', ev: 1 } },
      atlas: () => ({ canvas: {}, uv: {} }),
    },
    BUSISO: {
      CELL: [40, 40],
      ANCHOR: [20, 30],
      atlas: () => ({ canvas: {}, uv: {} }),
      portrait: () => 'data:image/png;base64,AA==',
    },
    BMTC_VEHICLES: {
      CATEGORIES: {
        vayu_vajra: { name: 'Vayu Vajra (Airport)', col: '#0f8a8f', lv: 'vayu' },
        metro_feeder: { name: 'Metro feeder', col: '#7a3fc0', lv: 'feeder' },
        big_circle: { name: 'Big Circle', col: '#2f8a4a', lv: 'sarige' },
        v_ksrtc: { name: 'V-KSRTC', col: '#b23a2e', lv: 'vajra' },
        depot_runs: { name: 'Depot runs', col: '#7c7c84', lv: 'sarige' },
        regular: { name: 'Regular', col: '#2563eb', lv: 'sarige' },
        unclassified: { name: 'Unclassified', col: '#6b7280', lv: 'sarige' },
      },
      classifyRow: () => ({
        catId: 'regular',
        category: { name: 'Bus<script>', col: '#2563eb' },
        modelId: 'ordinary-bs4',
        confidence: 'HIGH',
      }),
      getAllCategories: () => [],
    },
    ROUTE_IDX: {},
    ROUTE_STOPS: {
      '335E_1': { d: [{ s: [['S1', 'Majestic<img src=x onerror=alert(1)>', 12.97, 77.57]] }] },
    },
    TIMINGS: {},
    SUN: {},
    hhmm: () => '12:00',
    inMin: () => '2 min',
    dataReady: true,
    STOPS: { features: [] },
    tagHTML: (sn) => `<span>${String(sn ?? '')}</span>`,
    stopsOf: () => [['S1', 'Majestic<img src=x onerror=alert(1)>', 12.97, 77.57]],
    snOf: () => '335E',
    codeFeat: () => ({ properties: { destinatio: '<script>xss()</script>', category: 'regular' } }),
    openStop: () => {},
    selectRoute: () => {},
    clearSelection: () => {},
    showCard: () => {},
    map: {
      addSource() {},
      addLayer() {},
      getLayer: () => null,
      getSource: () => null,
      getZoom: () => 12,
      getCenter: () => ({ lng: 77.59, lat: 12.97 }),
      getBearing: () => 0,
      getPitch: () => 0,
      getContainer: () => makeEl('map'),
      getCanvasContainer: () => makeEl('canvas-wrap'),
      on() {},
      off() {},
      once() {},
      isStyleLoaded: () => false,
      loaded: () => false,
      project: () => ({ x: 200, y: 400 }),
      flyTo() {},
      stop() {},
      jumpTo() {},
      setPaintProperty() {},
      setLayoutProperty() {},
    },
  };
  context.escHtml = context.BUSMAP.escHtml;
  context.window = context;

  // Expose internal helpers safely via a small test probe appended to the IIFE
  const instrumented = liveSource.replace(
    /function setOn\(v\) \{/,
    'contextProbe({ lvOf, chips, paintBus, TRACK }); function setOn(v) {'
  );
  let probe = null;
  context.contextProbe = (p) => { probe = p; };

  vm.runInNewContext(instrumented, context);
  assert.ok(probe);

  // Nullish and non-string flags must not throw in lvOf / chips
  assert.equal(probe.lvOf(null), 'sarige');
  assert.equal(probe.lvOf(undefined), 'sarige');
  assert.equal(probe.lvOf(123), 'sarige');
  assert.equal(probe.lvOf('e'), 'astra');
  assert.equal(probe.chips(null), '');
  assert.equal(probe.chips(undefined), '');

  // Untrusted strings in paintBus must be HTML-escaped
  const evilReg = 'KA01<img src=x onerror=alert(1)>';
  const evilDest = '<svg onload=alert(1)>';
  const row = [
    evilReg, '335E_1', 12.97, 77.57, 90, Date.now() / 1000, 'G',
    [[0, Date.now() / 1000 + 120]], '335E',
    null, null, null, 25, 'moving', 0, null, null, evilDest, 1,
  ];
  probe.TRACK.set(evilReg, { v: row, ready: false });
  probe.paintBus(evilReg, true);

  const cardTitle = getEl('card-title').innerHTML;
  const cardSub = getEl('card-sub').innerHTML;
  const busFacts = getEl('lv-busfacts').innerHTML;
  assert.ok(!cardTitle.includes('<svg'));
  assert.ok(cardTitle.includes('&lt;svg onload=alert(1)&gt;'));
  assert.ok(!cardSub.includes('<img'));
  assert.ok(cardSub.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!busFacts.includes('<img'));
  assert.ok(busFacts.includes('&lt;img src=x onerror=alert(1)&gt;'));
});
