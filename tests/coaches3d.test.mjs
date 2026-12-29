import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const coachesSource = fs.readFileSync(path.resolve('namma bus live/coaches.js'), 'utf8');
const coaches3dSource = fs.readFileSync(path.resolve('namma bus live/coaches3d.js'), 'utf8');

function makeMockCtx(width = 156, height = 116) {
  return {
    width,
    height,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    rect() {},
    arc() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    setTransform() {},
    fillRect() {},
    fillText() {},
    drawImage() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    getImageData(_x, _y, w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
  };
}

function loadCoaches3d() {
  const context = {
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    RegExp,
    window: { devicePixelRatio: 1 },
    document: {
      createElement(tag) {
        assert.equal(tag, 'canvas');
        const c = {
          width: 0,
          height: 0,
          _ctx: null,
          getContext(kind) {
            assert.equal(kind, '2d');
            if (!c._ctx) c._ctx = makeMockCtx(c.width, c.height);
            return c._ctx;
          },
          toDataURL(mime) {
            return `data:${mime};size=${c.width}x${c.height}`;
          },
        };
        return c;
      },
    },
  };
  vm.runInNewContext(`${coachesSource}\n${coaches3dSource}\nthis.COACH3D = COACH3D; this.COACH = COACH;`, context);
  return context;
}

test('COACH3D.dirOf handles normal, negative, and non-finite bearings safely', () => {
  const { COACH3D } = loadCoaches3d();
  assert.equal(COACH3D.dirOf(0, 0), 0);
  assert.equal(COACH3D.dirOf(90, 0), 4);
  assert.equal(COACH3D.dirOf(359, 0), 0);
  assert.equal(COACH3D.dirOf(-90, 0), 12);
  assert.equal(COACH3D.dirOf(Number.NaN, 0), 0);
  assert.equal(COACH3D.dirOf(90, Number.POSITIVE_INFINITY), 4);
});

test('COACH3D.portrait falls back to sarige for unknown and prototype livery keys', () => {
  const { COACH3D } = loadCoaches3d();
  const sarige = COACH3D.portrait('sarige');
  assert.match(sarige, /^data:image\/png;size=/);
  assert.equal(COACH3D.portrait('unknown-livery'), sarige);
  assert.equal(COACH3D.portrait('toString'), sarige);
  assert.equal(COACH3D.portrait('constructor'), sarige);
});

test('COACH3D.atlas and COACH3D.attach generate 16 heading sprites per livery and guard missing events', () => {
  const { COACH3D, COACH } = loadCoaches3d();
  const at = COACH3D.atlas(1, 2048);
  const liveries = Object.keys(COACH.L);
  assert.equal(Object.keys(at.uv).length, liveries.length * 16);

  const added = new Map();
  const handlers = new Map();
  const mockMap = {
    hasImage: (id) => added.has(id),
    addImage: (id, img, opts) => added.set(id, { img, opts }),
    isStyleLoaded: () => true,
    on: (ev, fn) => handlers.set(ev, fn),
    once: () => {},
  };

  COACH3D.attach(mockMap);
  assert.equal(added.size, liveries.length * 16);

  // Trigger styleimagemissing with prototype and unknown keys safely
  const missingHandler = handlers.get('styleimagemissing');
  assert.ok(missingHandler);
  missingHandler({ id: 'iso-toString-0' });
  missingHandler({ id: 'iso-unknown-1' });
  assert.equal(added.size, liveries.length * 16);
});
