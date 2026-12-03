import { createScenarioFetch, type Route, type RequestRecord } from '../../index.js';
const routes = [{ url: '/a', data: [{ id: 1 }] }, { url: '/b', sequence: [{ state: 'error', status: 503 }, { state: 'empty' }] }] as const satisfies readonly Route[];
const api = createScenarioFetch({ routes, presets: { retry: routes }, historyLimit: 10 });
const fetcher: typeof fetch = api.fetch;
void fetcher(new URL('https://scenario.test/a'), { signal: new AbortController().signal });
api.sequence('/a', [{ state: 'offline' }, { data: 'back' }] as const);
api.set('/a', { state: 'slow', delay: 50 }, 'POST');
api.use('retry'); api.remove('/a'); api.clearHistory(); api.reset();
const records: RequestRecord[] = api.history(); void records;
// @ts-expect-error Invalid scenario name
api.set('/a', { state: 'delayed' });
// @ts-expect-error Sequence and single-scenario fields are mutually exclusive
createScenarioFetch({ routes: [{ url: '/a', sequence: [{}], data: true }] });
// @ts-expect-error Invalid method
api.set('/a', {}, 'TRACE');
// @ts-expect-error Invalid history limit type
createScenarioFetch({ historyLimit: 'ten' });
