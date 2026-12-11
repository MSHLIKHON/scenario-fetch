# Scenario Fetch

A small `fetch` wrapper for exercising UI states, with no runtime dependencies.
Version 0.2.0. Package name: `scenario-fetch`.

[Try the live playground](https://mshlikhon.github.io/scenario-fetch/) · [Report a bug](https://github.com/MSHLIKHON/scenario-fetch/issues)

## Quick start

```sh
npm install --save-dev scenario-fetch
```


```js
import { createScenarioFetch } from 'scenario-fetch';

const api = createScenarioFetch({
  routes: [{ url: '/api/products', data: [{ id: 1, name: 'Notebook' }] }]
});

const response = await api.fetch('/api/products');
console.log(await response.json());

api.set('/api/products', { state: 'slow', delay: 3000, data: [] });
api.set('/api/products', { state: 'error', status: 429 });
api.set('/api/products', { state: 'empty' });
api.set('/api/products', { state: 'offline' });
```

Only calls through `api.fetch` are mocked. Inject it into your API layer during
development or tests. It never patches global fetch, XHR, browser navigation,
Axios, service workers or third-party clients. It needs standard Fetch APIs:
Node 18+ or modern browsers. ESM only; TypeScript declarations included.

## Repeatable retries

```js
api.sequence('/api/products', [
  { state: 'error', status: 503 },
  { state: 'success', data: [{ id: 1 }] }
]);
```

Entries are consumed in request-start order, even when requests are concurrent.
The final entry repeats. A pre-aborted request does not consume an entry; a
request aborted while waiting does. `set` replaces a sequence with one response.
`reset()` restores the routes supplied at creation, discards added routes and
rewinds counters, clears history and restarts request IDs. Changes affect future requests; in-flight requests keep their
selected scenario. Independent clients never share state.

## React integration

[Runnable React example](examples/react/) includes scenario switching, retry,
request cancellation and stale-response protection with React Strict Mode.
The example has its own dependencies and does not add React to the library.

## Named presets

```js
const api = createScenarioFetch({
  routes: [{ url: '/products', data: [{ id: 1 }] }],
  presets: {
    retry: [{ url: '/products', sequence: [
      { state: 'error', status: 503 },
      { data: [{ id: 1 }] }
    ] }],
    offline: [{ url: '/products', state: 'offline' }]
  }
});
api.use('retry'); // Replace the entire active route set; restart this sequence.
api.use('offline');
api.reset();      // Return to the initial routes.
```

Presets are validated and JSON-snapshotted at creation. `use()` does not clear
history. Unknown names throw without changing active routes. A route may contain
`sequence` or single-scenario fields, but cannot combine both. Calls to `set()`
and `sequence()` intentionally replace an existing matching route.

## Query-specific routes

```js
api.set('/products', { data: [] });
api.set('/products?page=2&sort=asc', { data: [{ id: 2 }] });
await api.fetch('/products?sort=asc&page=2'); // Query-specific response.
await api.fetch('/products?page=3');          // Path-only fallback.
api.remove('/products?page=2&sort=asc');      // Returns true if removed.
```

## Request history

```js
const records = api.history();
// [{ id: 1, method: 'GET', url: 'https://scenario.test/products',
//    state: 'success', outcome: 'response', status: 200 }]
api.clearHistory();
```

History defaults to the most recent 100 requests. Set `historyLimit: 0` to disable
it, or an integer up to 10000. Only origin/path, method, state, status, ID and
outcome are recorded. Headers, bodies, credentials, query values and fragments
are excluded. Paths themselves can contain sensitive information; history stays
in memory and is never transmitted by this package.

Outcomes: `pending`, `response` (including HTTP errors), `offline`, `aborted`,
`unhandled`, `passthrough`, `failed`. History returns detached snapshots; new
snapshots reflect completed requests. Invalid inputs and pre-aborted requests
are not recorded. Clearing history or resetting does not cancel in-flight calls.

## Matching and network behavior

- Exact origin + pathname + method, with GET as the route default.
- A route with a query matches that exact set of query parameters. Query key
  order is normalized, but repeated values keep their order. Extra parameters
  do not match a query-specific route.
- Query-specific routes take priority over path-only routes. Path-only routes
  ignore request queries. Request fragments are ignored; route fragments are
  rejected. No wildcards or path parameters yet.
- Duplicate routes within one route list are rejected after normalization.
- Relative routes use `baseURL`, defaulting to browser `location.origin`, or
  `https://scenario.test` outside HTTP(S) browser origins. Set `baseURL` explicitly for Node or
  cross-origin testing. A route for one origin never matches another origin.
- Missing routes reject by default. No actual network request is made.
- Explicit `unhandled: 'passthrough'` delegates missing routes to `fetch` (or a
  custom `fetch` option). This can send real network traffic. Relative URLs are
  resolved against `baseURL` before delegation.
- Standard Request inputs, method overrides, headers and AbortSignal are accepted.

## Response rules

| State | Default status | Default JSON data | Default delay |
| --- | --- | --- | --- |
| success | 200 | null | 0 |
| slow | 200 | null | 1000ms |
| error | 500 | `{ "error": "Simulated API error" }` | 0 |
| empty | 200 | `[]` | 0 |
| offline | rejects with TypeError | no response | 0 |

Any state can use a nonnegative integer `delay` in milliseconds, up to 2147483647.
HTTP errors resolve with `response.ok === false`; they do not reject. Offline
rejects. Abort signals reject with their reason and cancel waiting timers.

`data` is JSON-serialized at configuration time, so later mutation cannot change
the response. Cycles and BigInt throw during setup. Normal JSON serialization
rules apply (for example Date becomes a string and NaN becomes null).
Each request gets a fresh Response; reading one body does not consume another.
HEAD and statuses 204/205 have no body. Error statuses must be 400–599; other
statuses must be 200–299. Custom headers are supported.

These are synthetic Responses: `url` is empty and no browser network request is
intercepted. Streaming, cookies, redirects, CORS enforcement, binary bodies,
progress and production network fidelity are outside this version's scope.

## How this fits

MSW already supports [response delays](https://mswjs.io/api/delay) and
[network errors](https://mswjs.io/docs/http/mocking-responses/network-errors). This project explores a
smaller integration: explicitly inject one fetch function, switch a scenario, and
reset it without a worker or global interception. It is not a replacement for
full network interception tools.

## Development

```sh
npm ci
npm run check
node examples/retry.js
node examples/presets.js
npm pack --dry-run
```

MIT licensed. Keep mocks in development/test wiring; production should use your
real API client.
