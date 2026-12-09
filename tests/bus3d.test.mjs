import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const bus3dSource = fs.readFileSync(path.resolve('namma bus live/bus3d.js'), 'utf8');

test('BUS3D_LIB.mountViewer removes window listeners and disposes resources on dispose()', () => {
  const windowListeners = new Map();
  let disposedGeos = 0;
  let disposedMats = 0;
  let rendererDisposed = false;

  const makeEl = () => ({
    style: {},
    clientWidth: 320,
    clientHeight: 180,
    innerHTML: '',
    children: [],
    parentNode: null,
    appendChild(el) { el.parentNode = this; this.children.push(el); return el; },
    removeChild(el) { el.parentNode = null; },
    addEventListener: () => {},
    setAttribute: () => {},
  });

  const makeMat = function () { return { dispose: () => { disposedMats++; } }; };
  const makeGeo = function () { return { dispose: () => { disposedGeos++; } }; };

  class Group {
    constructor() { this.children = []; this.position = { x: 0, y: 0, z: 0, set() {} }; this.rotation = { x: 0, y: 0, z: 0 }; }
    add(c) { this.children.push(c); }
    remove(c) { this.children = this.children.filter(x => x !== c); }
    traverse(fn) { fn(this); for (const c of this.children) if (c.traverse) c.traverse(fn); else fn(c); }
  }
  class Mesh {
    constructor(g, m) { this.geometry = g; this.material = m; this.position = { x: 0, y: 0, z: 0, set() {} }; this.rotation = { x: 0, y: 0, z: 0 }; }
    traverse(fn) { fn(this); }
  }

  const domEl = makeEl();
  const context = {
    window: {
      devicePixelRatio: 1,
      addEventListener: (ev, fn) => {
        if (!windowListeners.has(ev)) windowListeners.set(ev, new Set());
        windowListeners.get(ev).add(fn);
      },
      removeEventListener: (ev, fn) => {
        windowListeners.get(ev)?.delete(fn);
      },
    },
    document: {
      createElement: () => ({
        ...makeEl(),
        width: 512,
        height: 128,
        getContext: () => ({
          fillStyle: '',
          font: '',
          textBaseline: '',
          fillRect: () => {},
          fillText: () => {},
          beginPath: () => {},
          moveTo: () => {},
          lineTo: () => {},
          quadraticCurveTo: () => {},
          closePath: () => {},
          fill: () => {},
          stroke: () => {},
          arc: () => {},
          roundRect: () => {},
        }),
      }),
    },
    THREE: {
      Group,
      Scene: Group,
      Mesh,
      Color: function () {},
      PerspectiveCamera: function () { return { position: { x: 0, y: 0, z: 0 }, lookAt: () => {}, updateProjectionMatrix: () => {} }; },
      WebGLRenderer: function () { return { domElement: domEl, setSize: () => {}, setPixelRatio: () => {}, render: () => {}, dispose: () => { rendererDisposed = true; } }; },
      AmbientLight: function () { return new Group(); },
      DirectionalLight: function () { return new Group(); },
      PlaneGeometry: makeGeo,
      BoxGeometry: makeGeo,
      CylinderGeometry: makeGeo,
      MeshBasicMaterial: makeMat,
      MeshStandardMaterial: makeMat,
      CanvasTexture: function () { return { minFilter: 0, dispose: () => {} }; },
      LinearFilter: 1,
      ACESFilmicToneMapping: 1,
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    console,
    Math,
  };

  vm.runInNewContext(`${bus3dSource}\nthis.BUS3D_LIB = BUS3D_LIB;`, context);
  const viewer = context.BUS3D_LIB.mountViewer(makeEl(), 'regular-city', { no: '335E', dest: 'Majestic' });

  assert.equal(windowListeners.get('mousemove')?.size, 1);
  assert.equal(windowListeners.get('mouseup')?.size, 1);

  viewer.dispose();
  assert.equal(windowListeners.get('mousemove')?.size, 0);
  assert.equal(windowListeners.get('mouseup')?.size, 0);
  assert.equal(rendererDisposed, true);
  assert.ok(disposedGeos > 0);
  assert.ok(disposedMats > 0);
});
