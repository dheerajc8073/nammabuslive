import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const demoSource = fs.readFileSync(path.resolve('namma bus live/demo.js'), 'utf8');

function loadDemo(search) {
  const origFetch = () => Promise.resolve(new Response('orig', { status: 200 }));
  const context = {
    location: { search },
    window: {
      fetch: origFetch,
      addEventListener: () => {},
    },
    document: {
      getElementById: () => null,
      querySelector: () => null,
    },
    Response,
    Promise,
    Map,
    Set,
    Date,
    Math,
  };
  vm.runInNewContext(demoSource, context);
  return { window: context.window, origFetch };
}

test('demo.js leaves window.fetch untouched without ?demo', () => {
  const { window, origFetch } = loadDemo('');
  assert.equal(window.fetch, origFetch);
  assert.equal(window.DEMO, undefined);
});

test('demo.js intercepts local data and delta requests when ?demo is set', async () => {
  const { window } = loadDemo('?demo');
  assert.ok(window.DEMO);
  assert.ok(window.DEMO.routes > 0);
  assert.ok(window.DEMO.buses > 0);

  const vehiclesRes = await window.fetch('./live/vehicles.json?t=123');
  assert.equal(vehiclesRes.status, 200);
  const snap = await vehiclesRes.json();
  assert.equal(snap.fmt, 2);
  assert.ok(Array.isArray(snap.v) && snap.v.length === window.DEMO.buses);

  const deltaRes = await window.fetch({ url: `live/delta/${snap.t - 10}.json` });
  assert.equal(deltaRes.status, 200);
  const d = await deltaRes.json();
  assert.equal(d.from, snap.t - 10);

  const futureDelta = await window.fetch(`live/delta/${snap.t + 10}.json`);
  assert.equal(futureDelta.status, 404);
});
