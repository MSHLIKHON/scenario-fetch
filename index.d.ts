export type ScenarioState = 'success' | 'slow' | 'error' | 'empty' | 'offline';
export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
export interface Scenario {
  state?: ScenarioState;
  /** JSON-serialized when configured; cycles and BigInt are rejected. */
  data?: unknown;
  /** Milliseconds; slow defaults to 1000, other states to 0. */
  delay?: number;
  /** Error: 400–599; other states: 200–299. */
  status?: number;
  headers?: HeadersInit;
}
export type Route = { url: string; method?: Method } &
  (Scenario & { sequence?: never } | { sequence: readonly Scenario[]; state?: never; data?: never; delay?: never; status?: never; headers?: never });
export type FetchFunction = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
export interface ScenarioOptions {
  routes?: readonly Route[];
  presets?: Readonly<Record<string, readonly Route[]>>;
  baseURL?: string;
  /** Max retained request records (0 disables history). Default 100; max 10000. */
  historyLimit?: number;
  /** Default error; passthrough can send real network requests. */
  unhandled?: 'error' | 'passthrough';
  fetch?: FetchFunction;
}
export interface RequestRecord {
  id: number;
  method: string;
  /** Origin and pathname only: excludes query, fragment, credentials. */
  url: string;
  state?: ScenarioState;
  status?: number;
  outcome: 'pending' | 'response' | 'offline' | 'aborted' | 'unhandled' | 'passthrough' | 'failed';
}
export interface ScenarioClient {
  fetch: FetchFunction;
  set(url: string, scenario: Scenario, method?: Method): void;
  /** Entries are consumed in request-start order; final entry repeats. */
  sequence(url: string, scenarios: readonly Scenario[], method?: Method): void;
  remove(url: string, method?: Method): boolean;
  /** Replace all active routes with a named preset; restart its sequences. */
  use(name: string): void;
  history(): RequestRecord[];
  clearHistory(): void;
  /** Restore initial routes and clear history; in-flight requests are unchanged. */
  reset(): void;
}
export declare function createScenarioFetch(options?: ScenarioOptions): ScenarioClient;
