# React integration example

Runnable React + Vite app using the published `scenario-fetch@0.2.0` package.
This example has its own dependencies; the core library stays independent of React.

```sh
cd examples/react
npm ci
npm run dev
```

Node.js requirement: `^20.19.0 || >=22.12.0`. Tests and production build:

```sh
npm test
npm run build
```

Choose a scenario and click **Load products**. Retry returns 503 once, then 200.
**Restart scenario** creates a fresh client and rewinds the sequence.

## Integration points

- `client.js` configures an isolated development client.
- `useProducts.js` receives a fetch function instead of importing the mock.
- `App.jsx` creates a new client only on initialization or scenario selection.
- `main.jsx` enables React Strict Mode.

Requests begin on user action, so Strict Mode effect checks do not consume retry
sequence entries. Cleanup aborts requests. An identity guard also ignores stale
results from fetch implementations that do not honor AbortSignal. The hook
checks HTTP status and validates the example's product response shape.

For your app, inject `api.fetch` in development/test wiring and the real fetch
function in production. Keep fetcher identity stable. Do not construct a fresh
client or bind a new fetch function on every render.

This is a learning example, not a React data-cache library. Framework data loaders
or query libraries may be a better fit for production caching and server rendering.
See React's [effect cleanup guidance](https://react.dev/learn/synchronizing-with-effects#fetching-data).
