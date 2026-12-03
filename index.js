const states = new Set(['success', 'slow', 'error', 'empty', 'offline']);
const methods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const scenarioFields = ['state', 'data', 'delay', 'status', 'headers'];
const defaultOrigin = () => /^https?:\/\//.test(globalThis.location?.origin ?? '') ? globalThis.location.origin : 'https://scenario.test';
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const searchKey = url => { const params = new URLSearchParams(url.search); params.sort(); const search = params.toString(); return search ? '?' + search : ''; };

/** Isolated, opt-in fetch scenarios. Never patches globals. */
export function createScenarioFetch(options = {}) {
  if (!isObject(options)) throw new TypeError('options must be an object');
  const { routes = [], presets = {}, historyLimit = 100, baseURL = defaultOrigin(), unhandled = 'error', fetch: fallback = globalThis.fetch?.bind(globalThis) } = options;
  const base = new URL(baseURL);
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password) throw new TypeError('baseURL must use HTTP or HTTPS without credentials');
  if (!isObject(presets)) throw new TypeError('presets must be an object');
  if (!Number.isInteger(historyLimit) || historyLimit < 0 || historyLimit > 10000) throw new RangeError('historyLimit must be an integer from 0 to 10000');
  if (!['error', 'passthrough'].includes(unhandled)) throw new TypeError('unhandled must be error or passthrough');
  if (unhandled === 'passthrough' && typeof fallback !== 'function') throw new TypeError('passthrough requires a fetch function');
  function key(url, method = 'GET') {
    if (typeof url !== 'string' || typeof method !== 'string') throw new TypeError('Route URL and method must be strings');
    method = method.toUpperCase();
    if (!methods.has(method)) throw new TypeError('Unsupported HTTP method');
    const resolved = new URL(url, base);
    if (!['https:', 'http:'].includes(resolved.protocol) || resolved.username || resolved.password) throw new TypeError('Routes must use HTTP or HTTPS without credentials');
    if (resolved.hash) throw new TypeError('Route URLs must not contain fragments');
    return method + ' ' + resolved.origin + resolved.pathname + searchKey(resolved);
  }
  function compile(config) {
    if (!isObject(config)) throw new TypeError('scenario must be an object');
    const { state = 'success', delay = state === 'slow' ? 1000 : 0, status = state === 'error' ? 500 : 200 } = config;
    if (!states.has(state)) throw new TypeError('Unknown scenario state');
    if (!Number.isInteger(delay) || delay < 0 || delay > 2147483647) throw new RangeError('delay must be an integer from 0 to 2147483647');
    if (!Number.isInteger(status) || (state === 'error' ? status < 400 || status > 599 : status < 200 || status > 299)) throw new RangeError('error status must be 400–599; other statuses must be 200–299');
    const headers = new Headers(config.headers);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json; charset=utf-8');
    const data = config.data === undefined ? state === 'empty' ? [] : state === 'error' ? { error: 'Simulated API error' } : null : config.data;
    const body = JSON.stringify(data);
    if (body === undefined) throw new TypeError('data must be JSON serializable');
    return { state, delay, status, headers: Array.from(headers), body };
  }
  function compileSequence(configs) {
    if (!Array.isArray(configs) || configs.length === 0) throw new TypeError('sequence must be a nonempty array');
    return Array.from(configs, compile);
  }
  function compileRoutes(definitions) {
    if (!Array.isArray(definitions)) throw new TypeError('routes must be an array');
    const result = new Map();
    for (const route of definitions) {
      if (!isObject(route) || typeof route.url !== 'string') throw new TypeError('Each route needs a url string');
      const id = key(route.url, route.method);
      if (result.has(id)) throw new TypeError(`Duplicate route: ${id}`);
      if ('sequence' in route && scenarioFields.some(field => field in route)) throw new TypeError('A route cannot combine sequence and single-scenario fields');
      result.set(id, 'sequence' in route ? compileSequence(route.sequence) : [compile(route)]);
    }
    return result;
  }
  const initial = compileRoutes(routes);
  const compiledPresets = new Map(Object.entries(presets).map(([name, definitions]) => [name, compileRoutes(definitions)]));
  const activate = definitions => new Map(Array.from(definitions, ([id, scenarios]) => [id, { scenarios, cursor: 0 }]));
  let registry = activate(initial), records = [], nextId = 0;
  function install(url, configs, method) {
    const id = key(url, method); const scenarios = compileSequence(configs);
    registry.set(id, { scenarios, cursor: 0 });
  }
  return {
    async fetch(input, init) {
      const url = new URL(input instanceof Request ? input.url : input, base);
      const request = input instanceof Request ? new Request(input, init) : new Request(url, init);
      request.signal.throwIfAborted();
      const pathId = request.method + ' ' + url.origin + url.pathname;
      const queryId = pathId + searchKey(url);
      const route = registry.has(queryId) ? queryId : pathId;
      const entry = registry.get(route);
      // No bodies, headers, query values, or credentials are recorded.
      const record = { id: ++nextId, method: request.method, url: url.origin + url.pathname, outcome: 'pending' };
      if (historyLimit > 0) { records.push(record); if (records.length > historyLimit) records.shift(); }
      try {
        if (!entry) {
          if (unhandled === 'error') { record.outcome = 'unhandled'; throw new TypeError(`No scenario for ${pathId}`); }
          const response = await fallback(request);
          record.outcome = 'passthrough'; record.status = response.status;
          return response;
        }
        const scenario = entry.scenarios[Math.min(entry.cursor, entry.scenarios.length - 1)];
        entry.cursor = Math.min(entry.cursor + 1, entry.scenarios.length);
        record.state = scenario.state;
        if (scenario.delay) await wait(scenario.delay, request.signal);
        request.signal.throwIfAborted();
        if (scenario.state === 'offline') { record.outcome = 'offline'; throw new TypeError('Failed to fetch (simulated offline)'); }
        const body = request.method === 'HEAD' || [204, 205].includes(scenario.status) ? null : scenario.body;
        const response = new Response(body, { status: scenario.status, headers: scenario.headers });
        record.outcome = 'response'; record.status = response.status;
        return response;
      } catch (error) {
        if (request.signal.aborted) record.outcome = 'aborted';
        else if (record.outcome === 'pending') record.outcome = 'failed';
        throw error;
      }
    },
    set(url, scenario, method = 'GET') { install(url, [scenario], method); },
    sequence(url, scenarios, method = 'GET') { install(url, scenarios, method); },
    remove(url, method = 'GET') { return registry.delete(key(url, method)); },
    use(name) {
      if (!compiledPresets.has(name)) throw new TypeError(`Unknown preset: ${name}`);
      registry = activate(compiledPresets.get(name));
    },
    history() { return records.map(record => ({ ...record })); },
    clearHistory() { records = []; },
    reset() { registry = activate(initial); records = []; nextId = 0; }
  };
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    function onAbort() { clearTimeout(timer); signal.removeEventListener('abort', onAbort); reject(signal.reason); }
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
}
