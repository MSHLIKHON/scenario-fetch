import { createScenarioFetch } from '../index.js';
const api = createScenarioFetch({
  baseURL: 'https://demo.test',
  presets: {
    retry: [{ url: '/products', sequence: [{ state: 'error', status: 503 }, { data: [{ id: 1 }] }] }],
    empty: [{ url: '/products', state: 'empty' }]
  }
});
api.use('retry');
console.log('First try:', (await api.fetch('/products')).status);
console.log('Retry:', await (await api.fetch('/products')).json());
api.use('empty');
console.log('Empty:', await (await api.fetch('/products')).json());
console.table(api.history());
