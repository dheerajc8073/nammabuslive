import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const deltaSource = fs.readFileSync(
  path.resolve('namma bus live/delta.js'),
  'utf8',
);

function loadBusDelta(mockFetch) {
  const context = {
    fetch: mockFetch,
    AbortController: globalThis.AbortController,
    Date: { now: () => 1_700_000_000_000 },
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(`${deltaSource}\nthis.BUSDELTA = BUSDELTA;`, context);
  return context.BUSDELTA;
}

function jsonResponse(body, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

test('BUSDELTA.feed preserves cols across delta updates', async () => {
  const nowSec = Math.floor(1_700_000_000_000 / 1000);
  const calls = [];
  const BUSDELTA = loadBusDelta((url) => {
    calls.push(url);
    if (url.startsWith('live/vehicles.json')) {
      return jsonResponse({
        t: nowSec - 5,
        cols: ['route', 'id', 'lat'],
        buses: [
          ['335E', 'KA01-1', 12.97],
          ['500D', 'KA01-2', 12.93],
        ],
      });
    }
    if (url === `live/delta/${nowSec - 5}.json`) {
      return jsonResponse({
        from: nowSec - 5,
        t: nowSec - 2,
        rm: ['KA01-2'],
        up: [['335E', 'KA01-1', 12.98]],
      });
    }
    return jsonResponse({}, 404);
  });

  const feed = BUSDELTA.feed('live/vehicles.json');
  const first = await feed.get();
  assert.deepEqual(Array.from(first.cols), ['route', 'id', 'lat']);
  assert.equal(first.buses.length, 2);

  const second = await feed.get();
  assert.deepEqual(Array.from(second.cols), ['route', 'id', 'lat']);
  assert.equal(second.t, nowSec - 2);
  assert.deepEqual(JSON.parse(JSON.stringify(second.buses)), [['335E', 'KA01-1', 12.98]]);
  assert.equal(feed.stats.deltas, 1);
});

test('BUSDELTA.feed falls back to column 0 when id column is absent', async () => {
  const nowSec = Math.floor(1_700_000_000_000 / 1000);
  const BUSDELTA = loadBusDelta((url) => {
    if (url.startsWith('live/vehicles.json')) {
      return jsonResponse({
        t: nowSec - 1,
        cols: ['bus_no', 'lat'],
        buses: [
          ['KA01-1', 12.97],
          ['KA01-2', 12.93],
        ],
      });
    }
    return jsonResponse({}, 404);
  });

  const feed = BUSDELTA.feed('live/vehicles.json');
  const snap = await feed.get();
  assert.equal(snap.buses.length, 2);
});

test('BUSDELTA.feed appends &t= when base URL already has query parameters', async () => {
  const nowSec = Math.floor(1_700_000_000_000 / 1000);
  const calls = [];
  const BUSDELTA = loadBusDelta((url) => {
    calls.push(url);
    return jsonResponse({ t: nowSec - 1, v: [['KA01-1', '335E']] });
  });

  const feed = BUSDELTA.feed('live/vehicles.json?city=blr');
  const snap = await feed.get();
  assert.equal(snap.v.length, 1);
  assert.match(calls[0], /^live\/vehicles\.json\?city=blr&t=\d+$/);
});

test('BUSDELTA.feed rejects malformed snapshot payloads', async () => {
  const BUSDELTA = loadBusDelta(() => jsonResponse(null));
  const feed = BUSDELTA.feed('live/vehicles.json');
  await assert.rejects(() => feed.get(), /invalid snapshot/);
});

test('BUSDELTA.feed falls back to full fetch when delta misses t or has non-array rows', async () => {
  const nowSec = Math.floor(1_700_000_000_000 / 1000);
  let fullCount = 0;
  const BUSDELTA = loadBusDelta((url) => {
    if (url.startsWith('live/vehicles.json')) {
      fullCount++;
      return jsonResponse({
        t: nowSec - 5,
        v: [['KA01-1', '335E'], 'bad-entry', []],
      });
    }
    if (url === `live/delta/${nowSec - 5}.json`) {
      return jsonResponse({ from: nowSec - 5, up: [['KA01-2', '500D']] });
    }
    return jsonResponse({}, 404);
  });

  const feed = BUSDELTA.feed('live/vehicles.json');
  const first = await feed.get();
  assert.equal(first.v.length, 1);

  const second = await feed.get();
  assert.equal(fullCount, 2);
  assert.equal(second.t, nowSec - 5);
});

test('BUSDELTA.feed ignores delta updates shorter than idCol or with empty ids', async () => {
  const nowSec = Math.floor(1_700_000_000_000 / 1000);
  const BUSDELTA = loadBusDelta((url) => {
    if (url.startsWith('live/vehicles.json')) {
      return jsonResponse({
        t: nowSec - 5,
        cols: ['route', 'id', 'lat'],
        buses: [['335E', 'KA01-1', 12.97]],
      });
    }
    if (url === `live/delta/${nowSec - 5}.json`) {
      return jsonResponse({
        from: nowSec - 5,
        t: nowSec - 2,
        up: [['ONLY_ROUTE'], ['335E', '', 12.99], ['500D', 'KA01-2', 12.91]],
      });
    }
    return jsonResponse({}, 404);
  });

  const feed = BUSDELTA.feed('live/vehicles.json');
  await feed.get();
  const updated = await feed.get();
  assert.equal(updated.buses.length, 2);
  assert.deepEqual(Array.from(updated.buses, (r) => r[1]), ['KA01-1', 'KA01-2']);
});

test('BUSDELTA.feed derives delta path before query/hash and rejects non-finite delta.t', async () => {
  const nowSec = Math.floor(1_700_000_000_000 / 1000);
  const calls = [];
  let stepCount = 0;
  const BUSDELTA = loadBusDelta((url) => {
    calls.push(url);
    if (url.startsWith('live/vehicles.json?next=/a/b')) {
      return jsonResponse({ t: nowSec - 3, v: [['KA01-1', '335E']] });
    }
    if (url === `live/delta/${nowSec - 3}.json` && stepCount++ === 0) {
      return jsonResponse({ from: nowSec - 3, t: Number.NaN, up: [] });
    }
    return jsonResponse({}, 404);
  });

  const feed = BUSDELTA.feed('live/vehicles.json?next=/a/b#frag');
  await feed.get();
  const after = await feed.get();
  assert.match(calls[0], /^live\/vehicles\.json\?next=\/a\/b&t=\d+#frag$/);
  assert.equal(calls[1], `live/delta/${nowSec - 3}.json`);
  assert.equal(after.t, nowSec - 3);
  assert.equal(feed.stats.full, 2);
});

