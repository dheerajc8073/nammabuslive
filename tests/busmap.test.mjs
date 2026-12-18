import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const busmapSource = fs.readFileSync(
  path.resolve('namma bus live/busmap.js'),
  'utf8',
);

function loadBusmap() {
  const context = {
    window: { innerWidth: 1280, devicePixelRatio: 1 },
    document: {
      getElementById: () => null,
      body: { classList: { contains: () => false, toggle: () => {} } },
    },
    navigator: { userAgent: 'Mozilla/5.0', hardwareConcurrency: 8 },
    location: { search: '' },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem: () => {} },
    fetch: () => Promise.resolve({ ok: false }),
    URLSearchParams,
    Map,
    Set,
    Date,
    Math,
  };
  vm.runInNewContext(`${busmapSource}\nthis.BUSMAP = BUSMAP;`, context);
  return context.BUSMAP;
}

test('BUSMAP.hhmm rolls over cleanly at 59.5+ minutes', () => {
  const BUSMAP = loadBusmap();
  assert.equal(BUSMAP.hhmm(5.995), '06:00');
  assert.equal(BUSMAP.hhmm(23.995), '00:00');
  assert.equal(BUSMAP.hhmm(6.5), '06:30');
});

test('BUSMAP.sunHours clamps polar latitudes without returning NaN', () => {
  const BUSMAP = loadBusmap();
  const [riseBlr, setBlr] = BUSMAP.sunHours(12.9716, 77.5946);
  assert.ok(Number.isFinite(riseBlr) && riseBlr > 5 && riseBlr < 7.5);
  assert.ok(Number.isFinite(setBlr) && setBlr > 17 && setBlr < 19.5);

  const [risePolar, setPolar] = BUSMAP.sunHours(85, 0);
  assert.ok(Number.isFinite(risePolar));
  assert.ok(Number.isFinite(setPolar));
});

test('BUSMAP.hoursClock renders valid dial and day/night split', () => {
  const BUSMAP = loadBusmap();
  const hours = Array.from({ length: 24 }, (_, h) => (h === 9 ? 12 : h >= 6 && h < 22 ? 4 : 0));
  const html = BUSMAP.hoursClock(hours, { lat: 12.9716, lon: 77.5946, place: 'Bengaluru' });
  assert.match(html, /Bengaluru today/);
  assert.match(html, /Busiest hour <b>09:00–10:00<\/b> · 12 departures/);
});

test('BUSMAP.escHtml and BUSMAP.railHTML escape special HTML characters', () => {
  const BUSMAP = loadBusmap();
  assert.equal(BUSMAP.escHtml('<script>"a&b\'</script>'), '&lt;script&gt;&quot;a&amp;b&#39;&lt;/script&gt;');
  const stops = [
    ['S1', 'Majestic & KBS', 12.97, 77.57],
    ['S2', '<img src=x onerror=alert(1)>', 12.98, 77.58],
  ];
  const html = BUSMAP.railHTML(stops, null, { head: 'A & B', note: '<b>Note</b>' });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<b>Note</b>'));
  assert.match(html, /Majestic &amp; KBS/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /&lt;b&gt;Note&lt;\/b&gt;/);
});

test('BUSMAP.dayShape, hoursClock, and busScale guard non-finite and short inputs', () => {
  const BUSMAP = loadBusmap();
  assert.equal(BUSMAP.busScale(Number.NaN), BUSMAP.BUS_SIZE[0][1]);
  assert.equal(BUSMAP.dayShape([Number.NaN, 10, 10]), 'Early morning only');
  const html = BUSMAP.hoursClock([Number.NaN, -5, 4], { lat: 'bad', lon: null, place: '<City>' });
  assert.ok(!html.includes('NaN'));
  assert.match(html, /&lt;City&gt; today/);
});

test('BUSMAP.pinEl guards non-finite and negative scale values without NaN SVG dimensions', () => {
  let createdHtml = '';
  const context = {
    window: { innerWidth: 1280, devicePixelRatio: 1 },
    document: {
      getElementById: () => null,
      createElement: () => ({
        className: '',
        set innerHTML(v) { createdHtml = v; },
        get innerHTML() { return createdHtml; },
      }),
      body: { classList: { contains: () => false, toggle: () => {} } },
    },
    navigator: { userAgent: 'Mozilla/5.0', hardwareConcurrency: 8 },
    location: { search: '' },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem: () => {} },
    fetch: () => Promise.resolve({ ok: false }),
    URLSearchParams,
    Map,
    Set,
    Date,
    Math,
  };
  vm.runInNewContext(`${busmapSource}\nthis.BUSMAP = BUSMAP;`, context);
  const BUSMAP = context.BUSMAP;

  for (const badScale of [Number.NaN, -2, 0, Number.POSITIVE_INFINITY]) {
    createdHtml = '';
    BUSMAP.pinEl('#2563eb', badScale);
    assert.ok(!createdHtml.includes('NaN'));
    assert.match(createdHtml, /width="26"\s+height="32"/);
  }
});
