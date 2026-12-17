import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const vehiclesSource = fs.readFileSync(
  path.resolve('namma bus live/vehicles.js'),
  'utf8',
);

function loadVehicles() {
  const context = { window: {} };
  vm.runInNewContext(`${vehiclesSource}\nthis.BMTC_VEHICLES = BMTC_VEHICLES;`, context);
  return context.BMTC_VEHICLES;
}

test('BMTC_VEHICLES.classifyRow handles numeric route codes and flags safely', () => {
  const V = loadVehicles();
  const res = V.classifyRow(['KA57F1001', 335, 12.97, 77.59, 90, 1700000000, 0]);
  assert.equal(res.catId, 'regular');
  assert.equal(res.source, 'service_schedule_gtfs');
});

test('BMTC_VEHICLES.classifyRow classifies D-number depot runs as depot_runs', () => {
  const V = loadVehicles();
  const res = V.classifyRow(['KA57F1002', 'W29A', 12.97, 77.59, 0, 1700000000, 'D', [], 'D12']);
  assert.equal(res.catId, 'depot_runs');
});

test('BMTC_VEHICLES.classifyRow classifies electric, airport AC, backend overrides, and invalid rows', () => {
  const V = loadVehicles();
  assert.equal(V.classifyRow(null).catId, 'unclassified');
  assert.equal(V.classifyRow(['KA51AH1234', '335E', 0, 0, 0, 0, 'e']).catId, 'electric');
  assert.equal(V.classifyRow(['KA01AR5555', 'KIA-9', 0, 0, 0, 0, 'a']).catId, 'vayu_vajra');
  assert.equal(V.classifyRow(['KA01AR5556', 'BMTC', 0, 0, 0, 0, '']).catId, 'unclassified');
  assert.equal(V.classifyRow(['KA01AR5557', 'BMTC', 0, 0, 0, 0, '', [], 'KIA-7A']).catId, 'vayu_vajra');

  const backendRow = ['KA01AR9999', '335E', 0, 0, 0, 0, '', [], '335E', 'vajra', 'vajra-volvo', 'HIGH'];
  const backendRes = V.classifyRow(backendRow);
  assert.equal(backendRes.catId, 'vajra');
  assert.equal(backendRes.source, 'backend_api');
});

test('BMTC_VEHICLES rejects prototype keys and unknown categories in helpers', () => {
  const V = loadVehicles();
  const protoRow = ['KA01AR1111', '335E', 0, 0, 0, 0, '', [], '335E', 'constructor'];
  const protoRes = V.classifyRow(protoRow);
  assert.equal(protoRes.catId, 'regular');
  assert.equal(protoRes.source, 'service_schedule_gtfs');

  assert.equal(V.getCategory('toString').id, 'unclassified');
  assert.equal(V.isCategoryVerified('nonexistent'), false);
  assert.equal(V.isCategoryVerified('unclassified'), false);
  assert.equal(V.isCategoryVerified('electric'), true);
});
