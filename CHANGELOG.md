# Changelog

## 0.2.0 — local release candidate

- Named presets replace the active route set and rewind preset sequences.
- Query-specific routes take priority over path-only routes.
- Bounded, in-memory request history with detached snapshots; no headers, bodies or query values retained.
- Route removal, history clearing, and reset behavior documented and tested.
- Duplicate normalized routes, ambiguous sequence definitions, and explicit null scenario options are rejected.
- Opaque browser origins fall back to the synthetic HTTP(S) base URL.
- TypeScript consumer tests cover valid and invalid API usage.

## 0.1.0 — local prototype

- Explicit fetch wrapper with five response states, delays, abort support and retry sequences.
