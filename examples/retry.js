// From this source checkout: node examples/retry.js
import { createScenarioFetch } from '../index.js';
const api = createScenarioFetch();
api.sequence('/api/products', [
  { state: 'error', status: 503 },
  { state: 'success', data: [{ id: 1, name: 'Notebook' }] }
]);
const first = await api.fetch('/api/products');
console.log('First attempt:', first.status);
const retry = await api.fetch('/api/products');
console.log('Retry:', retry.status, await retry.json());
