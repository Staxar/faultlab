# Data Overrides — design reference

Historical design and shipped behavior below. Future work is governed by [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), especially FL-002–FL-010. Do not use this historical P1/P2/P3 list as a second implementation queue.

## Current implementation
Core supports ordered custom JSON values, insertion under existing parents, removal,
indexed and wildcard traversal, append with `/-`, and whole-body replacement with an empty
pointer. The editor supports a transient preview and can prefill an override from recorded
Fetch/XHR requests. Named GraphQL operations in JSON POST requests can be matched through the
existing rule matcher. See [STATUS.md](STATUS.md) for validation and [ROADMAP.md](ROADMAP.md)
for follow-up work.

## P1 — precise data overrides
- Set any valid JSON value; add absent properties explicitly; distinguish missing, null, empty string, zero and false.
- Nested paths, indexed array elements, wildcard selections and match count/no-match warnings.
- Full response replacement, ordered operations, original HTTP status by default.
- Before/after preview using synthetic or transient local data; do not persist captured bodies by default.
- Create overrides from recorded requests; match URL, method and GraphQL operation; enable once, N times or until stopped.
- Validate at UI, message and persistence boundaries; enforce size/depth limits and safe property handling; fail open for unreadable responses.

Example: GET /api/products/42 returns {"price":129,"stock":5,"image":"photo.png"}. Set /price to 0, /stock to 0, remove /image. Verify unavailable product and missing image independently of HTTP failure.

## P2 — UX
Separate Scenarios, Recorder, Data Overrides and Observatory, with persistent active status and stop control. Add request search, rule hit counts, unmatched reasons, reusable checkout/auth/GraphQL/pagination recipes, versioned local scenario import/export and explicit redaction review. Improve keyboard focus, narrow-panel layout and empty states.

## P3 — future
Deterministic response sequences, safe request replay, scenario composition, CI integration, optional team sharing. No added permissions, external data transfer or paid services without review.

## Acceptance criteria
Core tests cover replacements, absent fields, nested arrays, wildcards, invalid pointers, malicious keys, operation ordering, non-JSON passthrough and compatibility. UI tests cover preview, activation and cancellation. Real Chromium tests prove local fixture JSON changes while HTTP status remains intact, then original responses return after deactivation. Cover Fetch/XHR, GraphQL matching, cleanup and concurrent requests. Mocked tests do not prove actual interception.
