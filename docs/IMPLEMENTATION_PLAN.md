# Implementation plan

Canonical machine-readable tasks: [iterations.json](iterations.json). Current gate: [progress.json](progress.json). Do not maintain a second checklist elsewhere. This document renders the initial approved direction; update it together with the registry when scope changes. All future acceptance markers below are **required future tests**, not existing or passing tests. Each row is a PR-sized vertical slice or a bounded milestone; split oversized slices into child iterations with new IDs and dependencies before coding. The sequence is deliberate: no next milestone until its predecessors are merged and validated. Independent sub-PRs may target the same active milestone, not advance it.

## FL-000 — Delivery foundation (v0.3)

- **Depends on:** none.
- **Goal:** Establish an executable roadmap and unambiguous ownership before feature changes.
- **Scope:** Canonical docs, dependency register, evidence gate, static boundaries, existing suites; no product changes.
- **Expected outcome / acceptance:** A clean checkout can validate the baseline; planned checks cannot pass without executed evidence.
- **Required automated evidence:**
  - [ ] unit: `accepts the built-in scenarios` — accepts the built-in scenarios
  - [ ] browser (real Chromium suite): `built extension loads its real service worker and panel` — built extension loads its real service worker and panel
  - [ ] browser (real Chromium suite): `real extension changes HTTP status and JSON then restores original responses` — real extension changes HTTP status and JSON then restores original responses
- [ ] Run `pnpm validate:iteration FL-000` and obtain green CI for the exact PR head.
- [ ] Review: Review validator code and CI log; inspect actual PR diff.
- [ ] Update STATUS; after merge record evidence in the next implementation PR (or final completion PR). Do not start the next milestone before verifying the previous merge and CI.

## FL-001 — Quality and contracts (v0.3)

- **Depends on:** FL-000.
- **Goal:** Make code changes safe to review.
- **Scope:** Configure pinned lint rules without blanket suppressions; typecheck tests; split runtime payload validators from UI; test untrusted inputs and persisted state; retain schema compatibility.
- **Expected outcome / acceptance:** Lint/typecheck enforced in CI; rejected malformed messages never alter storage.
- **Required automated evidence:**
  - [ ] unit: `[FL-001-01]` — Lint rejects forbidden fixture patterns, allows compliant code; CI also runs lint and typecheck:tests scripts.
  - [ ] unit: `[FL-001-02]` — Reject malformed, oversized and unknown messages and persisted shapes; valid legacy scenarios still normalize.
  - [ ] browser (real Chromium suite): `[FL-001-03]` — Send malformed runtime message to real service worker and assert storage and activation are unchanged.
- [ ] Run `pnpm validate:iteration FL-001` and obtain green CI for the exact PR head.
- [ ] Review: Review lint exceptions and lockfile; no new dependencies without rationale.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-002 — Session lifecycle (v0.3)

- **Depends on:** FL-001.
- **Goal:** Separate observation, injection and monitoring state.
- **Scope:** Explicit selected-tab identity, session generation, detach/navigation/stop transitions; restore rules and release paused traffic; retain existing scenarios.
- **Expected outcome / acceptance:** Capture and injection can be controlled independently; no cross-tab mutation.
- **Required automated evidence:**
  - [ ] unit: `[FL-002-01]` — Exercise start/stop, navigation, detach, generation change, stale callbacks, and independent observation/injection flags.
  - [ ] browser (real Chromium suite): `[FL-002-02]` — Switch target/detach mid-flight; prove no rule applies to another tab and original responses resume.
  - [ ] browser (real Chromium suite): `[FL-002-03]` — Stop while a request is delayed or paused; fixture receives exactly one request and no pending operation remains.
- [ ] Run `pnpm validate:iteration FL-002` and obtain green CI for the exact PR head.
- [ ] Review: Review CDP ownership and race cases.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-003 — Passive network capture (v0.3)

- **Depends on:** FL-002.
- **Goal:** Discover real API traffic without injecting faults.
- **Scope:** Network events/CDP body access as appropriate; correlate request IDs, method, URL, status, timing, GraphQL name; observation does not pause traffic; bounded metadata.
- **Expected outcome / acceptance:** REST and GraphQL discovered while injection off, same responses received by app.
- **Required automated evidence:**
  - [ ] unit: `[FL-003-01]` — Distinct request and redirect identities even for same endpoint; grouped identities remain stable and cannot cross sessions.
  - [ ] browser (real Chromium suite): `[FL-003-02]` — With injection off, discover actual REST and two same-URL GraphQL operations and compare status/timing metadata with fixture traffic.
  - [ ] browser (real Chromium suite): `[FL-003-03]` — Assert observation-only mode issues no Fetch.enable/request pause and fixture returns original responses.
- [ ] Run `pnpm validate:iteration FL-003` and obtain green CI for the exact PR head.
- [ ] Review: Inspect CDP lifecycle and fixture server request counts.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-004 — Transient response samples (v0.3)

- **Depends on:** FL-003.
- **Goal:** Make captured JSON available safely.
- **Scope:** Per-request samples in memory; explicit capture consent, bounded sizes/history/depth, stale session rejection, clear/stop behavior, unavailable reason; no raw body persistence/logging.
- **Expected outcome / acceptance:** Select captured response after request finishes; sensitive sentinel absent from storage and exports.
- **Required automated evidence:**
  - [ ] unit: `[FL-004-01]` — Byte and entry limits, deterministic eviction, depth rejection and stale-generation rejection using synthetic bodies.
  - [ ] browser (real Chromium suite): `[FL-004-02]` — Read a synthetic sentinel from the selected real response; clear/stop and inspect chrome.storage.local and UI to prove no retained raw body.
  - [ ] browser (real Chromium suite): `[FL-004-03]` — Non-JSON, oversize, unreadable and detached response samples produce explicit reasons; original network traffic unaffected.
- [ ] Run `pnpm validate:iteration FL-004` and obtain green CI for the exact PR head.
- [ ] Review: Review privacy policy updates and sample data flow.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-005 — UI shell and design system (v0.3)

- **Depends on:** FL-004.
- **Goal:** Create a compact accessible workspace without rewriting core.
- **Scope:** Extract shared layout, controls, feature components, runtime client; preserve old features; responsive Explorer/Overrides/Scenarios/Diagnostics navigation and separate capture/injection indicators.
- **Expected outcome / acceptance:** Keyboard navigation, no horizontal overflow at 320/480/960; legacy workflow still works.
- **Required automated evidence:**
  - [ ] unit: `[FL-005-01]` — ui-state-contract
  - [ ] browser: `[FL-005-02]` — workspace-navigation-and-focus
  - [ ] browser: `[FL-005-03]` — workspace-legacy-regression
- [ ] Run `pnpm validate:iteration FL-005` and obtain green CI for the exact PR head.
- [ ] Review: Inspect screenshots at 320, 480, 960 px; record artifact and findings.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-006 — API Explorer (v0.3)

- **Depends on:** FL-005.
- **Goal:** Make discovery visible and searchable.
- **Scope:** Default Explorer; group by method/exact endpoint/operation with individual instances; filters, status/time/count, selected-request details, empty states and clear capture.
- **Expected outcome / acceptance:** Selecting one of two same-endpoint operations shows the correct actual response.
- **Required automated evidence:**
  - [ ] unit: `[FL-006-01]` — explorer-grouping
  - [ ] browser (real Chromium suite): `[FL-006-02]` — Select actual operation A/B sharing URL and verify correct independent JSON, status and request identity.
  - [ ] browser: `[FL-006-03]` — explorer-filters
- [ ] Run `pnpm validate:iteration FL-006` and obtain green CI for the exact PR head.
- [ ] Review: Review request list and detail screenshots; no extra raw data collection.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-007 — JSON tree and field selection (v0.3)

- **Depends on:** FL-006.
- **Goal:** Remove manual path entry from normal workflows.
- **Scope:** Expandable typed JSON tree, search, copy path, array nodes, escaped keys, keyboard navigation; use chosen sample, not global paths.
- **Expected outcome / acceptance:** Selecting nested fields constructs correct JSON Pointer including escaped keys and arrays.
- **Required automated evidence:**
  - [ ] unit: `[FL-007-01]` — Generate correct escaped JSON Pointers for slash/tilde keys, root, nested arrays and wildcard options; reject unsafe traversal.
  - [ ] browser: `[FL-007-02]` — json-tree-select-and-search
  - [ ] browser: `[FL-007-03]` — json-tree-keyboard
- [ ] Run `pnpm validate:iteration FL-007` and obtain green CI for the exact PR head.
- [ ] Review: Inspect narrow and wide screenshots; no unsafe HTML rendering.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-008 — Visual override editor (v0.3)

- **Depends on:** FL-007.
- **Goal:** Create an override directly from the selected real response.
- **Scope:** Contextual set/remove/null/add/append/root replace; type-aware inputs; actual before/after; exact matcher prefilled; manual advanced mode; no implicit save of captured body.
- **Expected outcome / acceptance:** User changes a nested field without entering URL, operation, pointer or original body; unrelated traffic unchanged; stop restores originals.
- **Required automated evidence:**
  - [ ] unit: `[FL-008-01]` — visual-override-draft
  - [ ] browser (real Chromium suite): `[FL-008-02]` — Through real extension UI, capture, choose operation and nested value, edit without typing matcher/pointer/sample, activate and observe modified app response.
  - [ ] browser (real Chromium suite): `[FL-008-03]` — Unrelated operation remains unchanged and original response returns after stop; saved config excludes unmodified captured data.
- [ ] Run `pnpm validate:iteration FL-008` and obtain green CI for the exact PR head.
- [ ] Review: Review persisted rule contains only explicitly authored replacement data.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-009 — Rule feedback and conflict detection (v0.3)

- **Depends on:** FL-008.
- **Goal:** Explain what actually happened.
- **Scope:** Per-rule matched/applied/skipped/error counts, timestamp and bounded reasons; preserve documented first-match behavior, warn on overlap, reset per activation.
- **Expected outcome / acceptance:** Counters distinguish matching, unchanged, limit exhausted and failed fulfillment.
- **Required automated evidence:**
  - [ ] unit: `[FL-009-01]` — Distinguish matched/applied/no-op/skipped/error; counts reset on activation and never increment successful applications on failed fulfillment.
  - [ ] browser (real Chromium suite): `[FL-009-02]` — Real requests exercise no-op, exhausted limit, failed/changed responses and compare UI counts against actual app results.
  - [ ] browser (real Chromium suite): `[FL-009-03]` — Two matching rules produce warning; current documented first-match behavior is preserved.
- [ ] Run `pnpm validate:iteration FL-009` and obtain green CI for the exact PR head.
- [ ] Review: Review diagnostics does not contain response values or credentials.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-010 — UX release stabilization (v0.3)

- **Depends on:** FL-009.
- **Goal:** Prepare 0.3.0 without publishing.
- **Scope:** Restore explicit dropdown/manual entry, onboarding, errors, focus, screenshot review, build identifier, privacy and user guide; keep old scenario formats 1–3.
- **Expected outcome / acceptance:** Full visual workflow verified with real extension; build version consistent; no regressions.
- **Required automated evidence:**
  - [ ] unit: `[FL-010-01]` — version-and-format-compat
  - [ ] browser: `[FL-010-02]` — Run end-to-end UI flows for scenario/recipe/editor/recorder/diagnostics and assert no horizontal overflow and usable focus at required widths.
  - [ ] browser (real Chromium suite): `[FL-010-03]` — real-session-recovery
- [ ] Run `pnpm validate:iteration FL-010` and obtain green CI for the exact PR head.
- [ ] Review: Manual timed usability target under 30 seconds from capture-ready fixture, not a claimed result; review 320/480/960 artifacts.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-011 — Scenario composition (v0.4)

- **Depends on:** FL-010.
- **Goal:** Reuse scenarios without mutating sources.
- **Scope:** Duplicate and select rules from saved scenarios, fresh IDs, deterministic order, safe import/export and activation isolation.
- **Expected outcome / acceptance:** Sources unchanged; new draft is independent and can be activated.
- **Required automated evidence:**
  - [ ] unit: `[FL-011-01]` — scenario-composition
  - [ ] browser: `[FL-011-02]` — scenario-compose-isolation
- [ ] Run `pnpm validate:iteration FL-011` and obtain green CI for the exact PR head.
- [ ] Review: Review conflict warnings and import migrations.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-012 — Response history and diff (v0.4)

- **Depends on:** FL-011.
- **Goal:** Compare actual API results locally.
- **Scope:** Bounded transient snapshots, structural JSON diff, added/removed/changed, arrays with documented identity semantics, before/after toggle.
- **Expected outcome / acceptance:** Diff accurately reports nested changes and excludes data after clear.
- **Required automated evidence:**
  - [ ] unit: `[FL-012-01]` — structural-diff
  - [ ] browser: `[FL-012-02]` — response-diff-history
- [ ] Run `pnpm validate:iteration FL-012` and obtain green CI for the exact PR head.
- [ ] Review: Review large sample performance and privacy.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-013 — GraphQL inspection (v0.4)

- **Depends on:** FL-012.
- **Goal:** Handle real-world GraphQL formats.
- **Scope:** Operation type/name, variables view with masking, errors at HTTP 200; GET, batch and persisted-query metadata; unknown operations explicit; do not guess identity.
- **Expected outcome / acceptance:** Two operations at same URL separate; batch and unnamed operations not misidentified.
- **Required automated evidence:**
  - [ ] unit: `[FL-013-01]` — graphql-transport-parsing
  - [ ] browser (real Chromium suite): `[FL-013-02]` — graphql-get-batch-persisted
  - [ ] browser (real Chromium suite): `[FL-013-03]` — graphql-http200-errors
- [ ] Run `pnpm validate:iteration FL-013` and obtain green CI for the exact PR head.
- [ ] Review: Review variables and credential masking.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-014 — Conditional matching (v0.4)

- **Depends on:** FL-013.
- **Goal:** Target only intended requests.
- **Scope:** Typed predicates for query and GraphQL variables, explicit absent/null semantics; versioned schema and safe traversal; preview matcher results.
- **Expected outcome / acceptance:** Only selected product/market changed; malformed predicates rejected.
- **Required automated evidence:**
  - [ ] unit: `[FL-014-01]` — conditional-matcher
  - [ ] browser (real Chromium suite): `[FL-014-02]` — graphql-variable-isolation
- [ ] Run `pnpm validate:iteration FL-014` and obtain green CI for the exact PR head.
- [ ] Review: Review backward compatibility and no arbitrary eval.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-015 — Request and header overrides (v0.4)

- **Depends on:** FL-014.
- **Goal:** Control outbound data safely.
- **Scope:** Explicit method/query/body/header edits; allowlist and prohibited header policy; preserve encoding; warn on state-changing requests; local fixtures only.
- **Expected outcome / acceptance:** Server sees intended edits, unrelated requests and restricted headers untouched.
- **Required automated evidence:**
  - [ ] unit: `[FL-015-01]` — request-edit-validation
  - [ ] browser (real Chromium suite): `[FL-015-02]` — request-override-server-observed
- [ ] Run `pnpm validate:iteration FL-015` and obtain green CI for the exact PR head.
- [ ] Review: Security review of auth/cookies/origin and mutation warnings.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-016 — Synthetic mocks (v0.4)

- **Depends on:** FL-015.
- **Goal:** Test without a backend response.
- **Scope:** Authored status/body/headers, matching and ordering, no upstream call for mocks, safe response encoding and limits.
- **Expected outcome / acceptance:** Fixture confirms zero upstream calls for matched mocks, one for unmatched.
- **Required automated evidence:**
  - [ ] unit: `[FL-016-01]` — mock-response-contract
  - [ ] browser (real Chromium suite): `[FL-016-02]` — mock-no-upstream
- [ ] Run `pnpm validate:iteration FL-016` and obtain green CI for the exact PR head.
- [ ] Review: Review CORS and non-JSON semantics.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-017 — Safe replay and developer export (v0.4)

- **Depends on:** FL-016.
- **Goal:** Reproduce requests intentionally.
- **Scope:** Preview redacted cURL/fetch/Playwright/HAR where supported; GET replay explicit; non-idempotent/GraphQL mutation requires separate confirmation; no silent credential forwarding.
- **Expected outcome / acceptance:** No replay without intent; cancelled mutation sends zero requests; exports mask secrets.
- **Required automated evidence:**
  - [ ] unit: `[FL-017-01]` — export-redaction
  - [ ] browser (real Chromium suite): `[FL-017-02]` — replay-intent-and-side-effects
- [ ] Run `pnpm validate:iteration FL-017` and obtain green CI for the exact PR head.
- [ ] Review: Review destination scope and sensitive headers.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-018 — Breakpoints and environment routing (v0.4)

- **Depends on:** FL-017.
- **Goal:** Provide controlled advanced debugging.
- **Scope:** Explicit pause/resume with timeout and detach fail-open; environment URL mapping and origin/credential guardrails; avoid forwarding auth cross-origin.
- **Expected outcome / acceptance:** Paused traffic always released or cleanly aborted; mapping restricted to approved local targets.
- **Required automated evidence:**
  - [ ] unit: `[FL-018-01]` — redirect-and-breakpoint-policy
  - [ ] browser (real Chromium suite): `[FL-018-02]` — breakpoint-release
  - [ ] browser (real Chromium suite): `[FL-018-03]` — environment-no-credential-leak
- [ ] Run `pnpm validate:iteration FL-018` and obtain green CI for the exact PR head.
- [ ] Review: Review added permissions or origins before enabling; no production traffic.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-019 — Unified diagnostics timeline (v0.5)

- **Depends on:** FL-018.
- **Goal:** Connect network, actions, faults and errors.
- **Scope:** Shared CDP identity where possible; bounded events, exact vs heuristic correlation, time units and ordering; no false causality.
- **Expected outcome / acceptance:** Known linked failure identified; unrelated nearby event labelled uncertain.
- **Required automated evidence:**
  - [ ] unit: `[FL-019-01]` — timeline-correlation
  - [ ] browser (real Chromium suite): `[FL-019-02]` — timeline-linked-and-unrelated
- [ ] Run `pnpm validate:iteration FL-019` and obtain green CI for the exact PR head.
- [ ] Review: Inspect investigation screenshots and correlation labels.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-020 — Smart diagnostics rules (v0.5)

- **Depends on:** FL-019.
- **Goal:** Surface useful evidence, not false certainty.
- **Scope:** Duplicate requests, retry bursts, slow/large responses, GraphQL errors, resource failures and redirect-loop hints with configurable thresholds.
- **Expected outcome / acceptance:** Synthetic fixture yields expected findings; normal polling is not an automatic failure.
- **Required automated evidence:**
  - [ ] unit: `[FL-020-01]` — diagnostic-thresholds
  - [ ] browser (real Chromium suite): `[FL-020-02]` — diagnostic-positive-negative
- [ ] Run `pnpm validate:iteration FL-020` and obtain green CI for the exact PR head.
- [ ] Review: Review false-positive examples and timing noise.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-021 — Investigation reports (v0.5)

- **Depends on:** FL-020.
- **Goal:** Make issues reproducible and shareable.
- **Scope:** Explicit sessions, evidence selection, redaction of URL/query/token/headers, report preview, screenshot warning, local Markdown/PDF.
- **Expected outcome / acceptance:** Synthetic secrets absent from redacted text; screenshots explicitly reviewed; report cites observed evidence.
- **Required automated evidence:**
  - [ ] unit: `[FL-021-01]` — report-redaction-contract
  - [ ] browser: `[FL-021-02]` — report-preview-and-clear
- [ ] Run `pnpm validate:iteration FL-021` and obtain green CI for the exact PR head.
- [ ] Review: Manual review of exported Markdown/PDF, no auto-sharing.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-022 — Resilience case generator (v0.6)

- **Depends on:** FL-021.
- **Goal:** Create safe edge-case drafts from response shape.
- **Scope:** Null/missing/type/empty/status/delay cases; exclusions for sensitive/state-changing APIs; deterministic bounded cases, never auto-activate.
- **Expected outcome / acceptance:** Generator produces valid independent scenarios and excludes restricted cases.
- **Required automated evidence:**
  - [ ] unit: `[FL-022-01]` — edge-case-generator
  - [ ] browser: `[FL-022-02]` — edge-case-drafts
- [ ] Run `pnpm validate:iteration FL-022` and obtain green CI for the exact PR head.
- [ ] Review: Review generated scenarios with synthetic fixture.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-023 — Test Lab runner (v0.6)

- **Depends on:** FL-022.
- **Goal:** Execute deterministic controlled tests.
- **Scope:** Explicit local/test target, sequential case lifecycle, reset/abort, explicit assertions, fail/unknown/pass distinction; no automatic mutations on production.
- **Expected outcome / acceptance:** Fixture with known pass/fail/unknown produces correct outcome and always restores traffic.
- **Required automated evidence:**
  - [ ] unit: `[FL-023-01]` — test-result-classification
  - [ ] browser (real Chromium suite): `[FL-023-02]` — test-lab-pass-fail-restore
- [ ] Run `pnpm validate:iteration FL-023` and obtain green CI for the exact PR head.
- [ ] Review: Review safety constraints, abort path and assertion validity.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-024 — Regression export and CLI (v0.6)

- **Depends on:** FL-023.
- **Goal:** Turn findings into repeatable tests.
- **Scope:** Generate readable Playwright cases and fixtures; optional local CLI/CI contract; no real response bodies in generated artifacts by default.
- **Expected outcome / acceptance:** Generated fixture test runs in CI and fails when expected assertion deliberately broken.
- **Required automated evidence:**
  - [ ] unit: `[FL-024-01]` — playwright-export-contract
  - [ ] browser (real Chromium suite): `[FL-024-02]` — generated-regression-executes
- [ ] Run `pnpm validate:iteration FL-024` and obtain green CI for the exact PR head.
- [ ] Review: Review generated test correctness, no secret data or arbitrary code execution.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-025 — Developer utilities (v0.7)

- **Depends on:** FL-024.
- **Goal:** Offer focused local tools used in debugging.
- **Scope:** JWT decode without claiming signature verification, JSON formatting/diff, storage inspector read-only first; explicit edits and restore; cookie values masked; no permission expansion without approval.
- **Expected outcome / acceptance:** Utilities work offline; invalid input safe; storage edits scoped and reversible.
- **Required automated evidence:**
  - [ ] unit: `[FL-025-01]` — utility-parsers
  - [ ] browser (real Chromium suite): `[FL-025-02]` — storage-scope-and-reset
- [ ] Run `pnpm validate:iteration FL-025` and obtain green CI for the exact PR head.
- [ ] Review: Review credential access and permission gates.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-026 — Feature flag adapters (v0.7)

- **Depends on:** FL-025.
- **Goal:** Change known local flag sources safely.
- **Scope:** Explicit source adapters for configured JSON/storage flags, typed values, original snapshot and restore; no universal detection claims.
- **Expected outcome / acceptance:** Only configured flags changed; reset restores prior value.
- **Required automated evidence:**
  - [ ] unit: `[FL-026-01]` — flag-adapter-contract
  - [ ] browser (real Chromium suite): `[FL-026-02]` — feature-flag-restore
- [ ] Run `pnpm validate:iteration FL-026` and obtain green CI for the exact PR head.
- [ ] Review: Review source-specific limits and no server flag changes.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-027 — Full workspace and optional performance (v0.7)

- **Depends on:** FL-026.
- **Goal:** Support larger investigations.
- **Scope:** Extension-page workspace sharing runtime client and selected session; no extra debugger owner; optional Web Vitals with explicit support states; defer WebSocket/a11y until justified.
- **Expected outcome / acceptance:** Panel and workspace show same state; closing either does not silently switch target.
- **Required automated evidence:**
  - [ ] unit: `[FL-027-01]` — workspace-state-contract
  - [ ] browser (real Chromium suite): `[FL-027-02]` — workspace-shared-session
  - [ ] browser (real Chromium suite): `[FL-027-03]` — performance-observation
- [ ] Run `pnpm validate:iteration FL-027` and obtain green CI for the exact PR head.
- [ ] Review: Inspect desktop and panel screenshots; review permissions.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-028 — AI-ready evidence and opt-in assistant (v0.8)

- **Depends on:** FL-027.
- **Goal:** Prepare safe external analysis only after explicit approval.
- **Scope:** Local sanitized evidence builder and preview first; optional provider behind interface, consent, cost controls, no raw capture upload; mocked provider until approval.
- **Expected outcome / acceptance:** No network call without approval; provider sees only confirmed sanitized fixture.
- **Required automated evidence:**
  - [ ] unit: `[FL-028-01]` — ai-evidence-redaction
  - [ ] browser (real Chromium suite): `[FL-028-02]` — ai-consent-no-egress
- [ ] Run `pnpm validate:iteration FL-028` and obtain green CI for the exact PR head.
- [ ] Review: External service, data transfer and paid integration require separate approval; keep disabled otherwise.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-029 — Release hardening (v1.0)

- **Depends on:** FL-028.
- **Goal:** Prepare professional release candidate.
- **Scope:** Regression, migration, memory/performance benchmarks, security and accessibility audit, documentation, release metadata and reproducible package; review permissions and Chrome policy.
- **Expected outcome / acceptance:** All required gates pass; clean install and migration proven; no publication.
- **Required automated evidence:**
  - [ ] unit: `[FL-029-01]` — release-migration
  - [ ] browser (real Chromium suite): `[FL-029-02]` — release-install-and-migrate
  - [ ] browser (real Chromium suite): `[FL-029-03]` — release-session-stress
- [ ] Run `pnpm validate:iteration FL-029` and obtain green CI for the exact PR head.
- [ ] Review: Manual release checklist, artifact review and explicit publishing approval.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.

## FL-030 — Team and commercial discovery (v1.0+)

- **Depends on:** FL-029.
- **Goal:** Validate future paid capabilities without adding costs.
- **Scope:** Evaluate user feedback, offline team bundles, CI integration, permission and legal requirements, pricing experiments; no cloud sync, billing or production changes without approval.
- **Expected outcome / acceptance:** Decision record with go/no-go, local sharing prototype if approved; if deferred, keep milestone open.
- **Required automated evidence:**
  - [ ] unit: `[FL-030-01]` — team-bundle-redaction
  - [ ] browser: `[FL-030-02]` — team-bundle-roundtrip
- [ ] Run `pnpm validate:iteration FL-030` and obtain green CI for the exact PR head.
- [ ] Review: Product approval for commercial scope, sharing, billing and external services.
- [ ] Update STATUS and record evidence after merge; do not advance progress until the previous milestone is accepted.
