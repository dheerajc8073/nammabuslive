import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const selfxSource = fs.readFileSync(path.resolve('namma bus live/selfx.js'), 'utf8');

function loadSelfx({ calm = false } = {}) {
  let repaints = 0;
  const classes = new Set(calm ? ['bm-calm'] : []);
  const context = {
    matchMedia: () => ({ matches: false }),
    navigator: { hardwareConcurrency: 8 },
    document: {
      documentElement: {
        classList: {
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          contains: (c) => classes.has(c),
        },
      },
    },
    performance: { now: () => 2000 },
    setTimeout: (fn) => { fn(); return 0; },
    Float32Array,
    Math,
  };
  vm.runInNewContext(`${selfxSource}\nthis.SELFX = SELFX;`, context);
  const map = {
    triggerRepaint: () => { repaints++; },
    getLayer: () => null,
    addLayer: () => {},
    getCanvas: () => ({ clientWidth: 800, clientHeight: 600 }),
  };
  return { SELFX: context.SELFX, map, classes, getRepaints: () => repaints };
}

test('SELFX handles shader compile failure without crashing render and cleans up on onRemove', () => {
  const { SELFX, map } = loadSelfx();
  const fx = SELFX.create(map, { tex: () => ({}) });
  let deletedShaders = 0;
  let deletedBufs = 0;
  let deletedProgs = 0;
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => false,
    deleteShader: () => { deletedShaders++; },
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    deleteProgram: () => { deletedProgs++; },
    createBuffer: () => ({}),
    deleteBuffer: () => { deletedBufs++; },
  };

  fx.layer.onAdd(map, gl);
  assert.equal(fx.layer.failed, true);
  assert.equal(deletedShaders, 2);

  fx.set({ id: 'KA01', lng: 77.59, lat: 12.97, col: [0, 0.5, 1], bw: 20, bh: 40, lift: 0, mk: 1, discR: 6, z: 12 });
  // Must safely no-op render when shader failed
  fx.layer.render(gl, new Float32Array(16));

  fx.layer.pr = {};
  fx.layer.buf = {};
  fx.layer.onRemove(map, gl);
  assert.equal(deletedBufs, 1);
  assert.equal(deletedProgs, 1);
});

test('SELFX reads bm-calm class dynamically after initialization', () => {
  const { SELFX, map, classes, getRepaints } = loadSelfx({ calm: false });
  const fx = SELFX.create(map, { tex: () => ({}) });
  fx.set({ id: 'KA02', lng: 77.59, lat: 12.97, col: [0, 0.5, 1], bw: 20, bh: 40, lift: 0, mk: 1, discR: 6, z: 12 });
  const before = getRepaints();
  classes.add('bm-calm');
  // Calling set again keeps running cleanly with dynamic calm check
  fx.set(null);
  assert.ok(getRepaints() > before);
});
