import { createScenarioFetch } from 'scenario-fetch';
const products = [{ id: 1, name: 'Field Notebook' }, { id: 2, name: 'Studio Mug' }];
export const scenarioNames = ['success', 'slow', 'error', 'empty', 'offline', 'retry'];
export function createDemoClient(name) {
  const api = createScenarioFetch({ baseURL: 'https://demo.test' });
  if (name === 'retry') api.sequence('/api/products', [{ state: 'error', status: 503 }, { data: products }]);
  else api.set('/api/products', {
    state: name,
    ...(name === 'slow' ? { delay: 1500 } : {}),
    ...(['success', 'slow'].includes(name) ? { data: products } : {})
  });
  return api;
}
