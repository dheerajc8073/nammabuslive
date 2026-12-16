import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const trafficSource = fs.readFileSync(path.resolve('namma bus live/traffic.js'), 'utf8');

function makeNode(tag) {
  const listeners = new Map();
  const classes = new Set();
  const node = {
    tagName: tag.toUpperCase(),
    id: '',
    type: '',
    className: '',
    textContent: '',
    value: '12',
    dataset: {},
    style: {},
    attributes: {},
    children: [],
    setAttribute: (k, v) => { node.attributes[k] = String(v); },
    getAttribute: (k) => node.attributes[k] ?? null,
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, force) => {
        const on = force === undefined ? !classes.has(c) : !!force;
        if (on) classes.add(c); else classes.delete(c);
        return on;
      },
      contains: (c) => classes.has(c),
    },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    trigger: (ev, arg = {}) => (listeners.get(ev) || []).forEach(fn => fn(arg)),
    appendChild: (c) => { node.children.push(c); return c; },
    insertBefore: (c) => { node.children.push(c); return c; },
    querySelector: (sel) => node._queries?.[sel] || null,
    querySelectorAll: (sel) => node._queryAll?.[sel] || [],
  };
  let html = '';
  Object.defineProperty(node, 'innerHTML', {
    get: () => html,
    set: (v) => {
      html = String(v);
      node._innerSetCount = (node._innerSetCount || 0) + 1;
      const rangeInput = makeNode('input');
      const typBtn = makeNode('button'); typBtn.dataset.m = 'typ';
      const nowBtn = makeNode('button'); nowBtn.dataset.m = 'now';
      const ids = {
        '#tr-updated': makeNode('span'),
        '#tr-hr-row': makeNode('div'),
        '#tr-hour-lbl': makeNode('b'),
        '#tr-city-lbl': makeNode('span'),
        '#tr-city-val': makeNode('b'),
        '#tr-seg-count': makeNode('div'),
        'input': rangeInput,
      };
      node._queries = ids;
      node._queryAll = { '[data-m]': [nowBtn, typBtn] };
    },
  });
  return node;
}

test('traffic.js preserves range input element across slider updates and avoids NaN timestamps', async () => {
  const cardById = new Map();
  const layerMenu = makeNode('div');
  let idleCb = null;
  const context = {
    window: {},
    document: {
      createElement: (tag) => makeNode(tag),
      head: makeNode('head'),
      body: {
        appendChild: (el) => { if (el.id) cardById.set(el.id, el); return el; },
      },
    },
    localStorage: {
      getItem: (k) => (k === 'mtcTraffic' ? '1' : null),
      setItem: () => {},
    },
    $: (id) => (id === 'layer-menu' ? layerMenu : null),
    DATA_V: '1',
    map: {
      loaded: () => false,
      once: (ev, cb) => { if (ev === 'idle') idleCb = cb; },
      getSource: () => ({ setData: () => {} }),
      getLayer: () => true,
      addSource: () => {},
      addLayer: () => {},
      setLayoutProperty: () => {},
      setPaintProperty: () => {},
      on: () => {},
    },
    fetch: (url) => {
      if (url.startsWith('data/seg_geo.json')) return Promise.resolve({ ok: false, status: 404 });
      if (url.startsWith('live/speeds.json')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ s: { '1|2': [14, 2, ...Array(24).fill(15)] }, city: { now: 14, h: Array(24).fill(15) } }),
        });
      }
      return Promise.resolve({ ok: false, status: 404 });
    },
    setInterval: () => 1,
    clearInterval: () => {},
    Date,
    Math,
    Promise,
  };

  vm.runInNewContext(trafficSource, context);
  assert.ok(idleCb);
  idleCb();
  await new Promise((r) => setTimeout(r, 20));

  const card = cardById.get('traffic-card');
  assert.ok(card);
  assert.equal(card._innerSetCount, 1);
  assert.equal(card._queries['#tr-updated'].textContent, '');

  const inputEl = card._queries.input;
  inputEl.value = '8';
  inputEl.trigger('input');
  // innerHTML must NOT be rebuilt when slider input fires
  assert.equal(card._innerSetCount, 1);
  assert.equal(card._queries['#tr-hour-lbl'].textContent, '08:00');

  const btn = layerMenu.children[0];
  assert.equal(btn.type, 'button');
  assert.equal(btn.attributes['aria-pressed'], 'true');
});
