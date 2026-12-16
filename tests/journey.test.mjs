import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const journeySource = fs.readFileSync(path.resolve('namma bus live/journey.js'), 'utf8');

function makeElement(id) {
  const listeners = new Map();
  const classes = new Set();
  return {
    id,
    value: '',
    innerHTML: '',
    style: {},
    dataset: {},
    focused: false,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    click() { this.trigger('click', { stopPropagation: () => {} }); },
    focus() { this.focused = true; },
    trigger(ev, e = {}) {
      for (const fn of listeners.get(ev) || []) fn(e);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

test('journey.js wires clear buttons and renders inline validation instead of alert', () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'search-view', 'plan-view', 'ai-view',
    'results', 'plan-results', 'plan-from', 'plan-to', 'plan-from-clear',
    'plan-to-clear', 'plan-submit-btn', 'card-close',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeElement(id)]));
  let alertCalled = false;

  const context = {
    window: {},
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeElement('body'),
    },
    alert: () => { alertCalled = true; },
    fetch: () => Promise.resolve({ ok: false }),
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(journeySource, context);

  // Empty submit shows inline hint without calling alert()
  els['plan-submit-btn'].click();
  assert.equal(alertCalled, false);
  assert.match(els['plan-results'].innerHTML, /Please enter both origin and destination/);

  // Typing shows clear button; clicking clear resets value and hides button
  els['plan-from'].value = 'Majestic';
  els['plan-from'].trigger('input');
  assert.equal(els['plan-from-clear'].style.display, 'flex');

  els['plan-from-clear'].click();
  assert.equal(els['plan-from'].value, '');
  assert.equal(els['plan-from-clear'].style.display, 'none');
  assert.equal(els['plan-from'].focused, true);
});

test('journey.js sanitizes malformed route colors and non-finite metrics on render', async () => {
  const ids = [
    'tab-search', 'tab-plan', 'tab-ai', 'search-view', 'plan-view', 'ai-view',
    'results', 'plan-results', 'plan-from', 'plan-to', 'plan-from-clear',
    'plan-to-clear', 'plan-submit-btn', 'card-close',
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeElement(id)]));
  els['plan-from'].value = 'Majestic';
  els['plan-to'].value = 'Indiranagar';

  const context = {
    window: {},
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeElement('body'),
    },
    alert: () => {},
    fetch: (url) => {
      if (String(url).includes('/journey/plan')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            itineraries: [{
              duration: Number.NaN,
              transfers: -1,
              walk_distance: Number.NaN,
              start_time: 1700000000000,
              end_time: 1700000600000,
              legs: [{
                mode: 'BUS',
                route: { short_name: '500D', color: 'red;position:fixed' },
              }],
            }],
          }),
        });
      }
      return Promise.resolve({ ok: false });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    console,
  };

  vm.runInNewContext(journeySource, context);
  els['plan-submit-btn'].click();
  await new Promise((r) => setTimeout(r, 20));

  assert.match(els['plan-results'].innerHTML, /background:#2563eb/);
  assert.doesNotMatch(els['plan-results'].innerHTML, /position:fixed/);
  assert.match(els['plan-results'].innerHTML, /Direct route/);
});
