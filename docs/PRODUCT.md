# FaultLab product and knowledge base

## Product direction
A local-first Chrome/Chromium developer tool for API debugging and frontend resilience. Target frontend/full-stack developers and QA, especially REST/GraphQL applications. Main value: reproduce a failure, change a real response without changing backend code, understand what occurred and turn it into a regression test. Primary UX: Capture → Inspect → Modify → Verify. Side panel first; full workspace later. Prioritize recurring debugging over feature count.

## Existing, verified baseline (0.2.1)
PRs #18–24: local network faults (HTTP error, delay, timeout, throttle, offline), scenario CRUD, application probability/limits, ordered JSON set/remove/null/empty/type mismatch, root/array/wildcard/append, original bytes for no-ops, response sequences, exact or substring endpoints, named GraphQL JSON POST, recorder metadata and interaction timeline, grouped console/network/runtime issues, notes/screenshots and local Markdown/PDF, scenario recipes and versioned import/export (1–3). Current adapter uses CDP Fetch request/response events and one selected tab. Actual Chrome behavior tested with local fixtures; Vite mock only for UI. See STATUS and architecture for details. No backend/account/analytics, no real response-body persistence by design, no production deployment authorized.

## Confirmed usability gaps
- Endpoint/operation/JSON field selects became datalist text inputs in #20; suggestions are hard to discover.
- Observed URLs/operations/paths are global; paths populated only for matching response actions, not passive discovery.
- FL-003 and FL-004 introduced independent passive observation and optional transient actual response samples. The advanced override preview still starts blank; users must enter pointers until FL-007/008.
- Oversized editor, inconsistent terminology, separate recorder/override flow and weak feedback on matching. Screenshots from owner support these issues; no fresh usability session performed here.
- Side panel main.tsx ~1919 lines; network adapter ~886 lines; background service worker owns lifecycle/storage/validation. Split gradually, not rewrite.
- Existing runtime selects first matching action; no explicit overlap explanation. Error correlation by request ID or time/origin is heuristic.
- GraphQL name parsing primarily JSON POST; no general GET/batch/persisted-query resolution. Only show supported semantics.
- Recorder and issue URLs/messages may contain sensitive values; basic redaction is not comprehensive. Existing screenshot notes persist by explicit user action.

## Target experience
Explorer (default) captures independently, searchable endpoint/operation instances, actual status/time, request/response details. Typed JSON tree supports field selection and before/after, creates exact scoped rule. Overrides show active state, applied/skipped reasons, stop. Scenarios offer reusable recipes, composition and imported drafts. Diagnostics joins network/fault/error timeline. Test Lab later runs explicit assertions and exports deterministic tests. Capture status separate from injection; no silent tab switch. Compact dark UI with orange accent, readable monospace data, native semantics, keyboard support, 320/480/960px widths. Advanced controls collapsed, manual entry always available. New user target: capture-ready fixture → change a field → verify under 30 seconds, measured manually with evidence, not claimed today.

## Business and boundaries
No pricing decision yet; Free core / paid advanced diagnostics or test automation are hypotheses, validate adoption first. No payments, external AI or cloud storage without owner approval. Do not copy competitors; differentiate through evidence-linked resilience and fast reproductions. No new permissions or production publication without review. Maintain compatibility with supported Chrome/Chromium, no promise of Firefox/Safari. Use synthetic fixtures, no real business traffic in CI. Backend state is not changed by response-only overrides; outbound request edits/replay are materially different and require safeguards.

## Deferred backlog and discovery
WebSocket inspector, accessibility scanner, multi-tab sessions, team collaboration, Jira/GitHub integration, advanced contract validation (JSON Schema/OpenAPI/GraphQL schema), network waterfall, cross-environment comparisons, and billing: evaluate after core flow; add iterations and acceptance tests only on approved scope. Feature flags require explicit adapters; no universal auto-detection. JWT decoding does not verify signature. Performance heuristics are hints; test pass requires assertions, not merely absence of runtime errors. AI suggestions are hypotheses and require opt-in redacted input, no automatic external transmission.

## Risks
| Risk | Mitigation |
|---|---|
| MV3 worker restarts / CDP detach | session generation, bounded queues, fail-open and lifecycle E2E |
| Sensitive response data | volatile bounded sample store, redaction, explicit capture, no logs/storage/export by default |
| Request replay side effects | explicit intent, GET not assumed harmless, mutation confirmation, approved targets |
| Broad match / cross-tab effects | exact scope, warnings, session owner, stop and restoration tests |
| Large JSON or high request rate | size/depth/time/memory budgets, eviction and unavailable states |
| Stale scenario file / migration | versioned schema and backwards compatibility tests |
| False diagnostic causality | exact vs heuristic labels; positive/negative fixtures |
| UX feature overload | progressive disclosure, task-based workflows, measured usability |
| Concurrent agents | one active milestone, scoped PRs, no overlapping edits, latest head CI |
