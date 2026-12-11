import React, { useState } from 'react';
import { createDemoClient, scenarioNames } from './client.js';
import { useProducts } from './useProducts.js';
export default function App() {
  // Client is created once per selection, never during rendering.
  const [selection, setSelection] = useState(() => ({ name: 'success', api: createDemoClient('success') }));
  const products = useProducts(selection.api.fetch);
  function select(name) { setSelection({ name, api: createDemoClient(name) }); }
  return <main>
    <p className="eyebrow">SCENARIO FETCH · REACT EXAMPLE</p>
    <h1>Test the whole story.</h1>
    <p>Choose a scenario, then load products. The retry scenario returns 503 once, then succeeds.</p>
    <div className="scenarios" role="group" aria-label="Scenario">
      {scenarioNames.map(name => <button key={name} aria-pressed={selection.name === name} onClick={() => select(name)}>{name}</button>)}
    </div>
    <div className="actions">
      <button onClick={products.load}>{products.phase === 'error' ? 'Retry products' : 'Load products'}</button>
      <button disabled={products.phase !== 'loading'} onClick={products.cancel}>Cancel</button>
      <button onClick={() => select(selection.name)}>Restart scenario</button>
    </div>
    <section aria-label="Product result" aria-live="polite" aria-busy={products.phase === 'loading'}>
      {products.phase === 'idle' && <p>Ready. Load products to begin.</p>}
      {products.phase === 'loading' && <p>Loading products…</p>}
      {products.phase === 'empty' && <p>No products found.</p>}
      {products.phase === 'cancelled' && <p>Request cancelled.</p>}
      {products.phase === 'error' && <p role="alert">{products.error.kind === 'http' ? 'Server returned ' : products.error.kind === 'data' ? 'Invalid response: ' : 'Network unavailable: '}{products.error.message}</p>}
      {products.phase === 'success' && <ul>{products.products.map(product => <li key={product.id}>{product.name}</li>)}</ul>}
    </section>
    <p className="note">All requests use the explicit mock fetch. No API traffic. Selecting a scenario cancels the previous request. Restart resets its sequence.</p>
    <a href="https://github.com/MSHLIKHON/scenario-fetch">Source and documentation</a>
  </main>;
}
