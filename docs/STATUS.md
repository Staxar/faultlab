# FaultLab status

## Controlled delivery

FL-000 accepted: [PR #25](https://github.com/Staxar/faultlab/pull/25), merge `b4080132a663407c906efbeb8670e35e1adda802`, [master CI](https://github.com/Staxar/faultlab/actions/runs/48643054129).

FL-001 accepted: [PR #26](https://github.com/Staxar/faultlab/pull/26), merge `a461d5aac4ae2036f8d7cf9086e6b6257b6665eb`, [master CI](https://github.com/Staxar/faultlab/actions/runs/48644957000). 25 Vitest, 13 Playwright, 7 validator tests and lint/typecheck passed.

FL-002 accepted: [PR #27](https://github.com/Staxar/faultlab/pull/27), merge `86166f604a646bc7d4728c0b85899493498d4f1a`, [master CI](https://github.com/Staxar/faultlab/actions/runs/48646657013). 26 Vitest, 15 Playwright, 7 validator tests.

FL-003 accepted: [PR #28](https://github.com/Staxar/faultlab/pull/28), merge `8344d59516f45ee30856f27718dbc31070461ec0`, [master CI](https://github.com/Staxar/faultlab/actions/runs/48647947449). 27 Vitest, 17 Playwright, 7 validator tests.

FL-004 accepted: [PR #29](https://github.com/Staxar/faultlab/pull/29), merge `6e538eba3961d1f86fe2fae941f8e7d83dc287d6`, [master CI](https://github.com/Staxar/faultlab/actions/runs/48651812869). 28 Vitest, 19 Playwright, 7 validator tests.

FL-005 accepted: [PR #30](https://github.com/Staxar/faultlab/pull/30), merge `e6e5c92983619ade2a80a4ade027c3d200693f86`, [master CI](https://github.com/Staxar/faultlab/actions/runs/48658950633). 29 Vitest, 21 Playwright, 7 validator tests. [Screenshot review](https://github.com/Staxar/faultlab/pull/30#issuecomment-7602070627): 12 images, 320/480/960, no visible clipping in synthetic views.

FL-006 accepted: [PR #31](https://github.com/Staxar/faultlab/pull/31), merge `96cae2fb30535c8b4b97d38d5691088554c6e655`, [master CI](https://github.com/Staxar/faultlab/actions/runs/48662960873). 30 Vitest, 23 Playwright, 7 validator tests.

FL-007 accepted: [PR #32](https://github.com/Staxar/faultlab/pull/32), merge `2374889c31dc71a0c8878ea5d1a3304e8166d70d`, [master CI](https://github.com/Staxar/faultlab/actions/runs/48733139810). 31 Vitest, 25 Playwright, 7 validator tests.

FL-008 accepted: [PR #33](https://github.com/Staxar/faultlab/pull/33), merge `092cb698174b1367764213845e67fe9dd6421312`, [master CI](https://github.com/Staxar/faultlab/actions/runs/49030269806). 33 Vitest, 27 Playwright, 7 validator tests. Real GraphQL visual override and restoration verified; only authored replacement saved.

FL-009 accepted: [PR #34](https://github.com/Staxar/faultlab/pull/34), merge `72f819372413da9c3672436008d92620a75404dc`, [master CI](https://github.com/Staxar/faultlab/actions/runs/49036999401). 34 Vitest, 29 Playwright, 7 validator tests; exact response and failure counters verified.

FL-010 accepted: [PR #35](https://github.com/Staxar/faultlab/pull/35), merge `0440f6d142516bcadeef3110aaa0f060ce66ac3c`, [master CI](https://github.com/Staxar/faultlab/actions/runs/50005876185). 35 Vitest, 31 Playwright, 7 validator tests, 33 required acceptance checks. [12 screenshots reviewed](https://github.com/Staxar/faultlab/pull/35#issuecomment-7799355491). Manual human timing target unverified; no publication. [PR #36](https://github.com/Staxar/faultlab/pull/36) patched semver to 6.3.2; [master CI](https://github.com/Staxar/faultlab/actions/runs/50006831290) passed.

FL-011 active: duplicate saved scenarios and compose selected rules with fresh scenario/rule IDs, stable source/rule ordering and conflict warnings. Copy/edit remains local and does not activate or mutate sources. Existing scenario file formats 1–3 unchanged. Exact-head acceptance and review pending.

## Data Overrides 2.0

Base: `master` at `3fb2bb8`. PRs #18 and #19 are merged. GitHub reported a successful FaultLab quality run for that commit.

- The scenario editor supports ordered `set` operations with JSON literals, missing properties under existing parents, nested replacement, array indexing and append, and whole-body replacement. Existing remove and preset operations remain available.
- Preview applies the same core operations to a user-entered sample and shows the match count for each operation. The sample stays in editor memory.
- Recorded Fetch/XHR selections can open an override draft with the endpoint, method, resource type and detected GraphQL operation prefilled. Saving requires an explicit replacement value.
- Blank application limit means continuous application. A limit of 1 applies once. Higher limits apply up to the configured count per activation. The adapter reserves a use before fulfilling a changed response and releases it on failure.
- Response status is preserved. Unreadable and non-JSON responses pass through. Replacement JSON, pointer depth, operation count and mutation output are bounded.

See [ROADMAP.md](ROADMAP.md) for queued work.

Validation at this milestone: frozen install with pnpm 10.15.0, workspace typecheck, 20 Vitest tests, Vite production build and 7 Playwright tests passed. Real Chromium verified Fetch/XHR, selective GraphQL matching, preserved HTTP status, one successful mutation across concurrent requests, reactivation and restoration. Playwright also verified recorder-to-editor authoring, validation, preview and local persistence.

## Side panel

Scenarios, Data Overrides, Network Recorder and Error Observatory have dedicated views. The active scenario and stop button stay visible while switching views. The scenario editor uses a native dialog for modal focus and Escape dismissal. Frozen install, typecheck, 20 unit tests, build and 8 Playwright tests passed. Playwright checked focus recovery after Escape and no horizontal overflow at 320 px.

## Scenario reuse

Scenario JSON format version 1 exports one configuration and imports it as a new custom draft. The user reviews the draft before saving or activating. Export prompts the user to review request matchers and replacement values before sharing.

Final local validation: frozen install, typecheck, 20 unit tests, production build and all 9 Playwright tests passed. Chromium confirmed invalid replacement JSON is rejected by the background message boundary and exercised one-shot, two-use and continuous rules. The scenario file round trip verified that an imported copy leaves the original preset and activation state intact.

## Exact endpoint matching

Recorder-created overrides match the HTTP(S) scheme, host, port and path. Query parameters may vary. Rules can still use the existing substring matcher, and the editor lets users choose either mode. Scenario files that include an exact matcher use version 2 so older clients reject the new field instead of interpreting the rule as a broader match. Other files use version 1.

Validation: frozen install, typecheck, 21 unit tests, production build and all 10 Playwright tests passed. Real Chromium left the neighboring GraphQL path untouched, applied the override with a different query, and preserved operation matching and application limits. Playwright also verified both scenario file versions.

## Runtime cleanup

Deactivating or changing a scenario releases pending delay and timeout requests even when Error
Observatory keeps Chrome Debugger attached. Toggling monitoring on the same tab keeps the active
scenario's existing application counts and throttle settings.

The new Chromium regression reproduced a timeout after deactivation on the previous build. It passed
with the fix and confirmed the paused request reached the server exactly once. Frozen install,
typecheck, 21 unit tests, production build and all 10 Playwright tests passed.

## Deterministic response sequences

A sequence rule serves 2–20 authored JSON bodies in response interception order. Successful
fulfillment advances the cursor, including for a replacement equal to the original body. The rule
preserves the upstream status and passes through after exhaustion or its application limit. Non-JSON
responses leave the cursor in place. Reactivation starts at the first response. The adapter bounds the
queue to 16 pending responses per rule. Sequence files use format version 3.

Frozen install, typecheck, 23 unit tests, production build and all 11 Playwright tests passed. Real
Chromium verified concurrent ordering, non-JSON passthrough, exhaustion, reactivation and restoration.
Playwright verified editing, reordering and version 3 import/export at 320 px.

## Scenario recipes

The Scenario Recipes library provides editable copies for checkout retry, an empty catalog,
an out-of-stock product and a polling transition. Each copy uses a new custom scenario ID and
starts with an exact `example.test` endpoint to replace with the application's URL. The library
keeps the original recipe reusable and leaves the active scenario in place.

Frozen install, typecheck, 23 unit tests, production build and all 12 Playwright tests passed.
Playwright verified recipe filtering, draft isolation, unchanged activation and the 320 px layout.
