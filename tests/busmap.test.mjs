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
