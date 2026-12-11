import { useEffect, useRef, useState, useCallback } from 'react';

/** Example hook: inject fetch; cancel superseded requests and ignore stale results. */
export function useProducts(fetcher) {
  const [state, setState] = useState({ phase: 'idle', products: [], error: null });
  const active = useRef(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    // A new fetcher identifies a new scenario/API client.
    setState({ phase: 'idle', products: [], error: null });
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, [fetcher]);
  const load = useCallback(async () => {
    if (!mounted.current) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState({ phase: 'loading', products: [], error: null });
    const isCurrent = () => mounted.current && active.current === controller;
    try {
      const response = await fetcher('/api/products', { signal: controller.signal });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.kind = 'http';
        throw error;
      }
      const products = await response.json();
      if (!Array.isArray(products) || !products.every(p => p && typeof p.id === 'number' && typeof p.name === 'string')) {
        const error = new Error('Expected a list of products'); error.kind = 'data'; throw error;
      }
      if (isCurrent()) setState({ phase: products.length ? 'success' : 'empty', products, error: null });
    } catch (error) {
      if (isCurrent()) {
        setState({ phase: controller.signal.aborted ? 'cancelled' : 'error', products: [],
          error: controller.signal.aborted ? null : { kind: error.kind ?? 'network', message: error.message ?? String(error) } });
      }
    } finally {
      if (isCurrent()) active.current = null;
    }
  }, [fetcher]);
  const cancel = useCallback(() => {
    const controller = active.current;
    if (!controller) return;
    active.current = null; // Even a fetcher that ignores AbortSignal cannot commit.
    controller.abort();
    if (mounted.current) setState({ phase: 'cancelled', products: [], error: null });
  }, []);
  return { ...state, load, cancel };
}
