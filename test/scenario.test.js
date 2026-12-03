import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createScenarioFetch } from '../index.js';

test('success returns independent JSON Responses and snapshots input', async () => {
  const data = [{ id: 1 }]; const headers = { 'x-demo': 'yes' };
  const api = createScenarioFetch({ routes: [{ url: '/items', data, headers }] });
  data[0].id = 99; headers['x-demo'] = 'no';
  const a = await api.fetch('/items'); const b = await api.fetch('/items');
  assert.equal(a.status, 200); assert.equal(a.ok, true); assert.equal(a.headers.get('x-demo'), 'yes');
  assert.deepEqual(await a.json(), [{ id: 1 }]); assert.deepEqual(await b.json(), [{ id: 1 }]);
});
test('all five states and HTTP failures vs network failures', async () => {
  const api = createScenarioFetch();
  api.set('/a', { state: 'empty' }); assert.deepEqual(await (await api.fetch('/a')).json(), []);
  api.set('/a', { state: 'error', status: 429 }); const e = await api.fetch('/a');
  assert.equal(e.ok, false); assert.equal(e.status, 429);
  api.set('/a', { state: 'offline' }); await assert.rejects(api.fetch('/a'), TypeError);
  api.set('/a', { state: 'slow', delay: 25, data: { ok: true } });
  const start = performance.now(); assert.deepEqual(await (await api.fetch('/a')).json(), { ok: true });
  assert.ok(performance.now() - start >= 15);
});
test('origin and method match exactly; request queries do not affect matching', async () => {
  const api = createScenarioFetch({ baseURL: 'https://app.example', routes: [{ url: '/a', data: 1 }, { url: '/a', method: 'POST', data: 2 }] });
  assert.equal(await (await api.fetch('/a?q=1#x')).json(), 1);
  assert.equal(await (await api.fetch(new URL('https://app.example/a'), { method: 'POST' })).json(), 2);
  await assert.rejects(api.fetch('https://other.example/a'), /No scenario/);
  await assert.rejects(api.fetch('/ab'), /No scenario/);
  await assert.rejects(api.fetch('/a', { method: 'DELETE' }), /No scenario/);
});
test('sequence holds final response; reset restores only initial routes', async () => {
  const api = createScenarioFetch({ routes: [{ url: '/a', data: 'original' }] });
  api.sequence('/a', [{ state: 'error', status: 503 }, { data: 'retried' }]);
  assert.equal((await api.fetch('/a')).status, 503);
  assert.equal(await (await api.fetch('/a')).json(), 'retried');
  assert.equal(await (await api.fetch('/a')).json(), 'retried');
  api.set('/new', { data: true }); api.reset();
  assert.equal(await (await api.fetch('/a')).json(), 'original');
  await assert.rejects(api.fetch('/new'), /No scenario/);
});
test('concurrency uses request-start order and keeps in-flight snapshots', async () => {
  const api = createScenarioFetch();
  api.sequence('/a', [{ delay: 25, data: 'first' }, { data: 'second' }]);
  const first = api.fetch('/a'); const second = api.fetch('/a');
  api.set('/a', { data: 'replacement' }); api.reset();
  assert.equal(await (await second).json(), 'second'); assert.equal(await (await first).json(), 'first');
});
test('clients are isolated and destructured fetch works', async () => {
  const a = createScenarioFetch(); const b = createScenarioFetch();
  a.set('/a', { data: 'a' }); b.set('/a', { data: 'b' });
  const { fetch } = a;
  assert.equal(await (await fetch('/a')).json(), 'a'); assert.equal(await (await b.fetch('/a')).json(), 'b');
});
test('pre-aborted calls do not consume sequence entries', async () => {
  const api = createScenarioFetch(); api.sequence('/a', [{ data: 1 }, { data: 2 }]);
  const controller = new AbortController(); const reason = new Error('stop'); controller.abort(reason);
  await assert.rejects(api.fetch('/a', { signal: controller.signal }), e => e === reason);
  assert.equal(await (await api.fetch('/a')).json(), 1);
});
test('abort cancels long waits and consumes a started entry', async () => {
  const api = createScenarioFetch(); api.sequence('/a', [{ delay: 100000, data: 1 }, { data: 2 }]);
  const controller = new AbortController();
  const pending = api.fetch('/a', { signal: controller.signal });
  controller.abort(); await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(await (await api.fetch('/a')).json(), 2);
});
test('Request inputs honor method overrides and body validation', async () => {
  const api = createScenarioFetch({ routes: [{ url: '/a', method: 'POST', data: 'post' }, { url: '/a', data: 'get' }] });
  const request = new Request('https://scenario.test/a', { method: 'POST', body: 'payload' });
  assert.equal(await (await api.fetch(request)).json(), 'post');
  assert.equal(await (await api.fetch('https://scenario.test/a', { method: 'get' })).json(), 'get');
  await assert.rejects(api.fetch('/a', { method: 'GET', body: 'no' }), TypeError);
});
test('passthrough is explicit, carries Request data, and leaves global fetch untouched', async () => {
  const original = globalThis.fetch; let captured;
  const api = createScenarioFetch({ baseURL: 'https://app.example', unhandled: 'passthrough', fetch: async r => { captured = r; return new Response('real'); } });
  const r = await api.fetch('/real?x=1', { method: 'POST', headers: { 'x-test': 'yes' }, body: 'hello' });
  assert.equal(await r.text(), 'real'); assert.equal(captured.url, 'https://app.example/real?x=1');
  assert.equal(captured.method, 'POST'); assert.equal(captured.headers.get('x-test'), 'yes'); assert.equal(await captured.text(), 'hello');
  assert.equal(globalThis.fetch, original);
});
test('bodyless HEAD/204/205 responses', async () => {
  const api = createScenarioFetch();
  for (const status of [204, 205]) { api.set('/a', { status, data: 'ignored' }); assert.equal(await (await api.fetch('/a')).text(), ''); }
  api.set('/a', { data: 'ignored' }, 'HEAD'); assert.equal(await (await api.fetch('/a', { method: 'HEAD' })).text(), '');
});
test('invalid configuration is rejected without replacing a valid route', async () => {
  const api = createScenarioFetch(); api.set('/a', { data: 'good' });
  for (const config of [null, [], { state: 'wat' }, { delay: NaN }, { delay: Infinity }, { delay: -1 }, { delay: 0.5 }, { delay: 2147483648 }, { status: 302 }, { status: 500 }, { state: 'error', status: 200 }, { data: 1n }, { data: () => {} }, { headers: { 'bad\nname': 'x' } }]) {
    assert.throws(() => api.set('/a', config));
  }
  const cycle = {}; cycle.self = cycle; assert.throws(() => api.set('/a', { data: cycle }));
  assert.throws(() => api.sequence('/a', []));
  assert.throws(() => api.sequence('/a', [{ data: 'bad' }, { state: 'wat' }]));
  assert.equal(await (await api.fetch('/a')).json(), 'good');
  assert.throws(() => api.set('/a#hash', {}));
  assert.throws(() => api.set('/a', {}, 'TRACE'));
  for (const options of [null, [], { routes: {} }, { routes: [null] }, { unhandled: 'unknown' }, { baseURL: 'file:///tmp' }, { unhandled: 'passthrough', fetch: false }]) assert.throws(() => createScenarioFetch(options));
});


test('sparse sequences are rejected atomically and route types are checked', async () => {
  const api = createScenarioFetch(); api.set('/a', { data: 'good' });
  assert.throws(() => api.sequence('/a', new Array(2)), TypeError);
  assert.throws(() => api.set(123, {}), TypeError);
  assert.throws(() => api.set('/a', {}, null), TypeError);
  assert.equal(await (await api.fetch('/a')).json(), 'good');
});

test('query-specific routes take priority and normalize key order', async () => {
  const api = createScenarioFetch({ routes: [
    { url: '/a', data: 'generic' },
    { url: '/a?sort=asc&page=2', data: 'page2' }
  ] });
  assert.equal(await (await api.fetch('/a?page=2&sort=asc#top')).json(), 'page2');
  assert.equal(await (await api.fetch('/a?page=3')).json(), 'generic');
  assert.equal(api.remove('/a?page=2&sort=asc'), true);
  assert.equal(api.remove('/a?page=2&sort=asc'), false);
  assert.equal(await (await api.fetch('/a?page=2&sort=asc')).json(), 'generic');
});
test('repeated query values preserve order and extra query values do not match exact routes', async () => {
  const api = createScenarioFetch({ routes: [{ url: '/a?tag=a&tag=b', data: true }] });
  assert.equal(await (await api.fetch('/a?tag=a&tag=b')).json(), true);
  await assert.rejects(api.fetch('/a?tag=b&tag=a'));
  await assert.rejects(api.fetch('/a?tag=a&tag=b&x=1'));
});
test('named presets replace the route set, rewind sequences and snapshot data', async () => {
  const presets = { retry: [{ url: '/a', sequence: [{ state: 'error', status: 503 }, { data: 'ok' }] }] };
  const api = createScenarioFetch({ routes: [{ url: '/original' }], presets });
  presets.retry[0].sequence[1].data = 'mutated';
  api.use('retry'); await assert.rejects(api.fetch('/original'));
  assert.equal((await api.fetch('/a')).status, 503); assert.equal(await (await api.fetch('/a')).json(), 'ok');
  assert.throws(() => api.use('missing')); assert.equal(await (await api.fetch('/a')).json(), 'ok');
  api.use('retry'); assert.equal((await api.fetch('/a')).status, 503);
  api.reset(); assert.equal((await api.fetch('/original')).status, 200); await assert.rejects(api.fetch('/a'));
});
test('history is bounded, excludes secrets, and returns independent snapshots', async () => {
  const api = createScenarioFetch({ historyLimit: 2, routes: [{ url: '/a', data: 'secret-body' }] });
  await api.fetch('/a?token=secret', { headers: { authorization: 'secret' } });
  let records = api.history(); assert.deepEqual(records, [{ id: 1, method: 'GET', url: 'https://scenario.test/a', outcome: 'response', state: 'success', status: 200 }]);
  records[0].status = 999; records.length = 0; assert.equal(api.history()[0].status, 200);
  await assert.rejects(api.fetch('/missing?password=secret'));
  api.set('/a', { state: 'offline' }); await assert.rejects(api.fetch('/a'));
  assert.deepEqual(api.history().map(r => r.outcome), ['unhandled', 'offline']);
  assert.ok(!JSON.stringify(api.history()).includes('secret'));
  api.clearHistory(); assert.deepEqual(api.history(), []);
  await assert.rejects(api.fetch('/a')); api.reset(); assert.deepEqual(api.history(), []);
});
test('history tracks pending and aborted calls without changing old snapshots', async () => {
  const api = createScenarioFetch({ routes: [{ url: '/a', delay: 100000 }] });
  const controller = new AbortController(); const pending = api.fetch('/a', { signal: controller.signal });
  const snapshot = api.history(); assert.equal(snapshot[0].outcome, 'pending');
  controller.abort('cancelled'); await assert.rejects(pending, e => e === 'cancelled');
  assert.equal(snapshot[0].outcome, 'pending'); assert.equal(api.history()[0].outcome, 'aborted');
});
test('history can be disabled and tracks passthrough failures', async () => {
  const off = createScenarioFetch({ historyLimit: 0 }); await assert.rejects(off.fetch('/a')); assert.deepEqual(off.history(), []);
  const failed = createScenarioFetch({ unhandled: 'passthrough', fetch: async () => { throw new Error('no network'); } });
  await assert.rejects(failed.fetch('/a'), /no network/); assert.equal(failed.history()[0].outcome, 'failed');
  const ok = createScenarioFetch({ unhandled: 'passthrough', fetch: async () => new Response('ok', { status: 201 }) });
  await ok.fetch('/a'); assert.equal(ok.history()[0].outcome, 'passthrough'); assert.equal(ok.history()[0].status, 201);
});
test('new configuration guards reject ambiguous routes and invalid presets', () => {
  for (const options of [
    { routes: [{ url: '/a' }, { url: '/a' }] },
    { routes: [{ url: '/a?x=1&y=2' }, { url: '/a?y=2&x=1' }] },
    { presets: null }, { presets: { a: null } },
    { routes: [{ url: '/a', sequence: [], data: [] }] },
    { routes: [{ url: '/a', sequence: new Array(2) }] },
    { historyLimit: -1 }, { historyLimit: 0.5 }, { historyLimit: 10001 },
    { baseURL: 'https://user:pass@example.com' }
  ]) assert.throws(() => createScenarioFetch(options));
  const api = createScenarioFetch();
  for (const scenario of [{ state: null }, { delay: null }, { status: null }]) assert.throws(() => api.set('/a', scenario));
  assert.throws(() => api.set('https://user:pass@example.com/a', {}));
});
test('use and reset leave in-flight responses unchanged and clearHistory stays clear', async () => {
  const api = createScenarioFetch({ routes: [{ url: '/a', delay: 15, data: 'old' }], presets: { fresh: [{ url: '/a', data: 'new' }] } });
  const old = api.fetch('/a'); api.use('fresh'); api.clearHistory();
  assert.equal(await (await old).json(), 'old'); assert.deepEqual(api.history(), []);
  assert.equal(await (await api.fetch('/a')).json(), 'new');
});

test('opaque origins use synthetic base; HTTP origins resolve local routes', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'location');
  try {
    Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'null' } });
    const opaque = createScenarioFetch({ routes: [{ url: '/a' }] }); await opaque.fetch('/a');
    assert.equal(opaque.history()[0].url, 'https://scenario.test/a');
    Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'https://browser.test' } });
    const browser = createScenarioFetch({ routes: [{ url: '/a' }] }); await browser.fetch('/a');
    assert.equal(browser.history()[0].url, 'https://browser.test/a');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'location', descriptor);
    else delete globalThis.location;
  }
});
