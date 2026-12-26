import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const busesSource = fs.readFileSync(path.resolve('namma bus live/buses.js'), 'utf8');
const bmtc3dSource = fs.readFileSync(path.resolve('namma bus live/bmtc3d.js'), 'utf8');

function makeMockCtx(width, height) {
  return {
    width,
    height,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    fillRect() {},
    strokeText() {},
    fillText() {},
    drawImage() {},
    createRadialGradient() {
      return { addColorStop() {} };
    },
    getImageData(x, y, w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
  };
}

function makeMockDocument() {
  return {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const canvas = {
        width: 0,
        height: 0,
        _ctx: null,
        getContext(kind) {
          assert.equal(kind, '2d');
          if (!canvas._ctx) canvas._ctx = makeMockCtx(canvas.width, canvas.height);
          return canvas._ctx;
        },
        toDataURL(mime) {
          return `data:${mime};size=${canvas.width}x${canvas.height}`;
        },
      };
      return canvas;
    },
  };
}

function loadBusArt() {
  const context = { document: makeMockDocument(), Math, Array, Object, String };
  vm.runInNewContext(`${busesSource}\nthis.BUSART = BUSART;`, context);
  return context.BUSART;
}

test('BUSART.of maps flags safely across strings, nullish, and numeric values', () => {
  const BUSART = loadBusArt();
  assert.equal(BUSART.of('eaK'), 'astra');
  assert.equal(BUSART.of('Ka'), 'vayu');
  assert.equal(BUSART.of('a'), 'vajra');
  assert.equal(BUSART.of('G'), 'sarige');
  assert.equal(BUSART.of(''), 'sarige');
  assert.equal(BUSART.of(null), 'sarige');
  assert.equal(BUSART.of(undefined), 'sarige');
  assert.equal(BUSART.of(335), 'sarige');
});

test('BUSART.portrait and BUSART.topView handle known, unknown, and prototype keys safely', () => {
  const BUSART = loadBusArt();
  assert.equal(BUSART.portrait('astra'), 'data:image/png;size=600x264');
  assert.equal(BUSART.topView('vajra'), 'data:image/png;size=120x288');
  assert.equal(BUSART.portrait('missing'), 'data:image/png;size=600x264');
  assert.equal(BUSART.topView('toString'), 'data:image/png;size=120x288');
  assert.equal(BUSART.portrait('constructor', true), 'data:image/png;size=600x264');
});

test('BUSART.register and BUSART.atlas generate expected map sprites and UV coordinates', () => {
  const BUSART = loadBusArt();
  const added = new Map();
  const mockMap = {
    hasImage: (id) => added.has(id),
    addImage: (id, img, opts) => added.set(id, { img, opts }),
  };

  BUSART.register(mockMap);
  const keys = Object.keys(BUSART.L);
  assert.equal(added.size, keys.length * 3);
  for (const k of keys) {
    assert.ok(added.has(`top-${k}`));
    assert.ok(added.has(`side-${k}-r`));
    assert.ok(added.has(`side-${k}-l`));
  }

  // Calling register again skips existing images without overwriting
  const prevTop = added.get('top-sarige');
  BUSART.register(mockMap);
  assert.equal(added.get('top-sarige'), prevTop);

  const at = BUSART.atlas();
  assert.equal(at.canvas.width, 1024);
  assert.ok(Array.isArray(at.uv.glow));
  assert.ok(Array.isArray(at.uv.snow));
  for (const k of keys) {
    assert.equal(at.uv[`top-${k}`].length, 4);
    assert.equal(at.uv[`side-${k}-r`].length, 4);
    assert.equal(at.uv[`side-${k}-l`].length, 4);
  }
});

test('BUSISO (bmtc3d.js) builds atlas UVs for all crowd levels and delegates portrait', () => {
  const mockCoach3d = {
    CELL: [40, 40],
    ANCHOR: [20, 30],
    atlas(scale) {
      return {
        canvas: { width: Math.round(160 * scale), height: Math.round(40 * scale) },
        uv: { 'sarige:0': [0, 0, 0.25, 1], 'astra:0': [0.25, 0, 0.5, 1] },
      };
    },
    portrait(lv) {
      return `coach3d:${lv}`;
    },
  };
  const context = {
    document: makeMockDocument(),
    COACH3D: mockCoach3d,
    Math,
    Array,
    Object,
    String,
  };
  vm.runInNewContext(`${busesSource}\n${bmtc3dSource}\nthis.BUSISO = BUSISO;`, context);
  const BUSISO = context.BUSISO;
  const at = BUSISO.atlas(1);
  assert.deepEqual([...at.cell], [40, 40]);
  assert.deepEqual([...at.anchor], [20, 30]);
  assert.ok(at.uv.glow);
  assert.ok(at.uv.snow);
  assert.ok(at.uv.zzz);
  assert.ok(at.uv['sarige:0:0']);
  assert.ok(at.uv['sarige:0:2']);
  assert.equal(BUSISO.portrait('vayu', 1), 'coach3d:vayu');
});
