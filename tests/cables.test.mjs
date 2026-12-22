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

test('BUSCABLES routes multi-hop paths with numeric and pipe-containing stop IDs', () => {
  const { cables } = createCablesFixture();
  const routes = [
    { id: '335E', num: '335E', color: '#2563eb', works: [{ id: 'W1', stops: [101, 102, 103, 104] }] },
  ];
  const segs = {
    '101|102': [[77.570, 12.970], [77.572, 12.9705], [77.574, 12.971]],
    '102|103': [[77.574, 12.971], [77.576, 12.9715], [77.578, 12.972]],
    '103|104': [[77.578, 12.972], [77.580, 12.9725], [77.582, 12.973]],
  };
  cables.build(routes, (a, b) => segs[`${a}|${b}`] || null);

  const numPath = cables.route([77.570, 12.970], [77.582, 12.973]);
  assert.ok(Array.isArray(numPath) && numPath.length >= 4);
  assert.deepEqual(JSON.parse(JSON.stringify(numPath[0])), [77.570, 12.970]);
  assert.deepEqual(JSON.parse(JSON.stringify(numPath[numPath.length - 1])), [77.582, 12.973]);

  const pipeRoutes = [
    { id: '500D', num: '500D', color: '#16a34a', works: [{ id: 'W2', stops: ['A|1', 'A|2', 'A|3', 'A|4'] }] },
  ];
  const pipeSegs = {
    'A|1|A|2': [[77.570, 12.970], [77.5715, 12.9705], [77.573, 12.971]],
    'A|2|A|3': [[77.573, 12.971], [77.5745, 12.9715], [77.576, 12.972]],
    'A|3|A|4': [[77.576, 12.972], [77.5775, 12.9725], [77.579, 12.973]],
  };
  cables.build(pipeRoutes, (a, b) => pipeSegs[`${a}|${b}`] || null);
  const pipePath = cables.leg('A|1', 'A|4', [77.570, 12.970], [77.579, 12.973]);
  assert.ok(Array.isArray(pipePath) && pipePath.length >= 4);
});

test('BUSCABLES guards invalid coordinates, nullish routes, and malformed feature collections', () => {
  const { cables } = createCablesFixture();
  cables.build(
    [null, { id: null }, { id: 'R1', num: '1', color: '#000', works: [null, { stops: [null, 'S1', 'S2'] }] }],
    (a, b) => (a === 'S1' && b === 'S2' ? [[77.57, 12.97], [77.5705, 12.9705], [77.571, 12.971]] : null),
  );
  assert.equal(cables.nearest(null), null);
  assert.equal(cables.nearest([Number.NaN, 12.97]), null);
  assert.equal(cables.route(null, [77.57, 12.97]), null);
  assert.equal(cables.leg('S1', 'S3', [77.57, 12.97], [undefined, 12.97]), null);
  assert.equal(cables.mark(null), null);
  const malformedFc = { type: 'FeatureCollection', features: [null, { properties: null }, { properties: { sn: 'R1' } }] };
  cables.mark(malformedFc);
  assert.equal(malformedFc.features[2].properties.cab, 1);
});
