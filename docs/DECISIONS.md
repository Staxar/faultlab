# Architecture decisions

Accepted direction for implementation; planned changes are not present merely because recorded here. Revisit with an ADR amendment and tests when assumptions change.

| ID | Decision | Rationale / tradeoff |
|---|---|---|
| ADR-001 | Keep pnpm workspace, strict TS, React/Vite, MV3; no rewrite | Existing core and Chromium regression coverage valuable; add dependencies only for concrete needs. |
| ADR-002 | Browser-neutral core; Chrome adapter in extension; typed runtime boundary | Portable unit tests and explicit untrusted inputs; avoid UI talking to debugger/storage. |
| ADR-003 | Passive observation independent of injection | Users need real API discovery without changing traffic; CDP Network lifecycle and samples require separate tests. |
| ADR-004 | Session-scoped transient samples, bounded and opt-in | Debug real responses while minimizing sensitive data; worker restart loses samples intentionally. |
| ADR-005 | One selected tab and debugger owner, generation-scoped cleanup | Avoid cross-tab effects and stale async work; multi-tab deferred. |
| ADR-006 | Preserve scenario formats 1–3 and existing first-match semantics | Compatibility; new schema revisions explicit; warn about overlapping rules. |
| ADR-007 | Visual field selection primary, manual pointer advanced | Avoid regression from hidden datalists; core generates/validates paths, UI previews real sample. |
| ADR-008 | Deterministic evidence, not test-count proxies | Real Chromium for interception; mocks only for UI; missing/skipped/failing evidence blocks iteration. |
| ADR-009 | Local-first, explicit approval for external/paid/permissions | Protect company data; no AI/cloud/billing/publishing by default. |
| ADR-010 | Replay/outbound changes distinct from response overrides | Side effects possible even with GET; explicit intent, scope, redaction and credential guardrails. |
| ADR-011 | Exact and heuristic correlations distinguished | Timing alone does not establish cause; test negative cases. |
| ADR-012 | Sequential milestone gate with atomic PRs | Avoid competing agents; evidence on exact head, review and merge before advancement. |
| ADR-013 | English canonical repo docs, Polish owner reports | Existing repo convention; avoid duplicate translations drifting. |
| ADR-014 | Reuse the locked TypeScript parser for targeted lint and strict test typecheck | No dependency expansion; small explicit rules with positive/negative fixtures. Revisit broader ESLint rules when needed. |
