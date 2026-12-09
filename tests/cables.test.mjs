import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const cablesSource = fs.readFileSync(path.resolve('namma bus live/cables.js'), 'utf8');

function createCablesFixture() {
  const sources = new Map();
  const map = {
    addSource: (id, def) => sources.set(id, { ...def, setData(d) { this.data = d; } }),
    getSource: (id) => sources.get(id),
    addLayer: () => {},
    getLayer: () => true,
    setPaintProperty: () => {},
    on: () => {},
    getZoom: () => 15,
    getBounds: () => ({ getWest: () => 77.5, getEast: () => 77.7, getSouth: () => 12.9, getNorth: () => 13.1 }),
  };
  const context = { Map, Set, Math };
  vm.runInNewContext(`${cablesSource}\nthis.BUSCABLES = BUSCABLES;`, context);
  const cables = context.BUSCABLES.create(map, { minzoom: 13, routeKey: 'sn' });
  return { cables, map };
}

test('BUSCABLES builds lanes, marks covered routes, and computes leg/route paths', () => {
  const { cables, map } = createCablesFixture();
  const routes = [
    { id: '335E', num: '335E', color: '#2563eb', trips: 100, works: [{ id: 'W1', stops: ['S1', 'S2', 'S3'] }] },
    { id: '500D', num: '500D', color: '#16a34a', trips: 80, works: [{ id: 'W2', stops: ['S1', 'S2'] }] },
  ];
  const segs = {
    'S1|S2': [[77.57, 12.97], [77.575, 12.972], [77.58, 12.975]],
    'S2|S3': [[77.58, 12.975], [77.585, 12.9775], [77.59, 12.98]],
  };
  cables.build(routes, (a, b) => segs[`${a}|${b}`] || null);

  assert.equal(cables.covered.has('335E'), true);
  assert.equal(cables.covered.has('500D'), true);

  const fc = {
    type: 'FeatureCollection',
    features: [{ properties: { sn: '335E' } }, { properties: { sn: 'UNCOVERED' } }],
  };
  cables.mark(fc);
  assert.equal(fc.features[0].properties.cab, 1);
  assert.equal(fc.features[1].properties.cab, undefined);

  const sourceData = map.getSource('cables').data;
  assert.ok(sourceData.features.length > 0);

  const legCoords = cables.leg('S1', 'S3', [77.57, 12.97], [77.59, 12.98]);
  assert.ok(Array.isArray(legCoords) && legCoords.length >= 2);
});

test('BUSCABLES resets cleanly when rebuilt and handles missing stops', () => {
  const { cables } = createCablesFixture();
  cables.build(null, null);
  cables.build([{ id: '1', num: '1', color: '#000', works: [{}] }], () => [[77.57, 12.97]]);
  assert.equal(cables.covered.size, 0);
});
