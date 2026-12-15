import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const coachesSource = fs.readFileSync(path.resolve('namma bus live/coaches.js'), 'utf8');
const busmapSource = fs.readFileSync(path.resolve('namma bus live/busmap.js'), 'utf8');

test('COACH.of maps BMTC fleet flags to expected liveries', () => {
  const ctx = {};
  vm.runInNewContext(`${coachesSource}\nthis.COACH = COACH;`, ctx);
  const { COACH } = ctx;

  assert.equal(COACH.of('Ge'), 'astra');
  assert.equal(COACH.of('Ka'), 'vayu');
  assert.equal(COACH.of('Va'), 'vajra');
  assert.equal(COACH.of('G'), 'sarige');
  assert.equal(COACH.of(''), 'sarige');
  assert.equal(COACH.of(123), 'sarige');
  assert.equal(COACH.of(null), 'sarige');
  assert.equal(COACH.L.astra.ev, 1);
  assert.equal(COACH.L.vayu.ac, 1);
});

test('BUSMAP.railHTML and BUSMAP.dayShape handle empty inputs safely', () => {
  const ctx = {
    window: { innerWidth: 1280, devicePixelRatio: 1 },
    document: {
      getElementById: () => null,
      body: { classList: { toggle: () => {}, contains: () => false } },
      documentElement: { style: { setProperty: () => {} } },
    },
    navigator: { userAgent: 'Mozilla/5.0', hardwareConcurrency: 4 },
    location: { search: '' },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null },
    URLSearchParams,
    Map,
  };
  vm.runInNewContext(`${busmapSource}\nthis.BUSMAP = BUSMAP;`, ctx);

  assert.equal(ctx.BUSMAP.railHTML([], []), '');
  assert.equal(ctx.BUSMAP.railHTML(null, []), '');
  assert.equal(ctx.BUSMAP.dayShape(null), '');
  assert.equal(ctx.BUSMAP.dayShape([]), '');
});
