import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const busmapSource = fs.readFileSync(path.resolve('namma bus live/busmap.js'), 'utf8');
const appSource = fs.readFileSync(path.resolve('namma bus live/app.js'), 'utf8');

function loadAppHelpers() {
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
  };
  const fakeMap = {
    addControl: () => {},
    on: () => {},
    once: () => {},
    getContainer: () => ({ addEventListener: () => {}, querySelector: () => null }),
    getPitch: () => 0,
    setPaintProperty: () => {},
    getLayer: () => null,
    getSource: () => null,
    resize: () => {},
  };
  const context = {
    window: { innerWidth: 1280, devicePixelRatio: 1 },
    document: doc,
    navigator: { userAgent: 'Mozilla/5.0', hardwareConcurrency: 8 },
    location: { search: '' },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem: () => {} },
    fetch: () => Promise.resolve({ ok: false }),
    maplibregl: {
      Map: function () { return fakeMap; },
      AttributionControl: function () {},
      NavigationControl: function () {},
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
    `${busmapSource}\n${appSource}\nthis.appTest = { parseRoutes, BMTC_FAM, tagHTML, safeHref, escHtml };`,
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
