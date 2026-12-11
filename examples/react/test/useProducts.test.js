import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.example' });
for (const name of ['window', 'document', 'HTMLElement', 'MutationObserver']) Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react');
const { renderHook, act, cleanup } = await import('@testing-library/react');
const { useProducts } = await import('../useProducts.js');
const { createDemoClient } = await import('../client.js');
const wrapper = ({ children }) => React.createElement(React.StrictMode, null, children);
afterEach(cleanup);

test('StrictMode supports success, empty, HTTP errors and offline errors', async () => {
  for (const [name, phase, kind] of [['success', 'success'], ['empty', 'empty'], ['error', 'error', 'http'], ['offline', 'error', 'network']]) {
    const api = createDemoClient(name);
    const { result, unmount } = renderHook(() => useProducts(api.fetch), { wrapper });
    assert.equal(result.current.phase, 'idle');
    await act(async () => { await result.current.load(); });
    assert.equal(result.current.phase, phase);
    if (kind) assert.equal(result.current.error.kind, kind);
    unmount();
  }
});
test('retry preserves sequence across renders and does not auto-consume in StrictMode', async () => {
  const api = createDemoClient('retry');
  const { result, rerender } = renderHook(() => useProducts(api.fetch), { wrapper });
  assert.equal(api.history().length, 0);
  await act(async () => { await result.current.load(); });
  assert.equal(result.current.error.message, 'HTTP 503'); rerender();
  await act(async () => { await result.current.load(); });
  assert.equal(result.current.phase, 'success'); assert.equal(api.history().length, 2);
});
test('cancel ignores a late response even when fetch ignores AbortSignal', async () => {
  let resolve;
  const fetcher = () => new Promise(r => { resolve = r; });
  const { result } = renderHook(() => useProducts(fetcher), { wrapper });
  let pending;
  act(() => { pending = result.current.load(); }); assert.equal(result.current.phase, 'loading');
  act(() => result.current.cancel()); assert.equal(result.current.phase, 'cancelled');
  await act(async () => { resolve(new Response(JSON.stringify([{ id: 1, name: 'late' }]))); await pending; });
  assert.equal(result.current.phase, 'cancelled');
});
test('changing client aborts old request and stale data cannot replace new results', async () => {
  let resolve, oldSignal;
  const old = (_url, { signal }) => { oldSignal = signal; return new Promise(r => { resolve = r; }); };
  const next = createDemoClient('success');
  const { result, rerender } = renderHook(({ fetcher }) => useProducts(fetcher), { wrapper, initialProps: { fetcher: old } });
  let pending; act(() => { pending = result.current.load(); });
  rerender({ fetcher: next.fetch }); assert.equal(oldSignal.aborted, true); assert.equal(result.current.phase, 'idle');
  await act(async () => { await result.current.load(); });
  await act(async () => { resolve(new Response(JSON.stringify([{ id: 1, name: 'old' }]))); await pending; });
  assert.equal(result.current.products[0].name, 'Field Notebook');
});
test('unmount cancels active work and malformed responses are identified', async () => {
  const api = createDemoClient('slow');
  const hook = renderHook(() => useProducts(api.fetch), { wrapper });
  let pending; act(() => { pending = hook.result.current.load(); }); hook.unmount(); await pending;
  assert.equal(api.history()[0].outcome, 'aborted');
  const malformed = async () => new Response('{}');
  const { result } = renderHook(() => useProducts(malformed), { wrapper });
  await act(async () => { await result.current.load(); });
  assert.equal(result.current.error.kind, 'data');
});
