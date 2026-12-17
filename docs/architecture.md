# FaultLab architecture

`@faultlab/core` is browser-independent. The extension owns Chrome APIs. The background service worker
currently owns state, session policy, and the Chrome Debugger adapter. Core provides types, validation,
matching, scenario generation, and JSON mutation helpers; there is no separate runtime Scenario Engine
class yet.

```ts
class ChromeNetworkAdapter {
  stop(): Promise<void>;
  applyRules(
    tabId: number,
    rules: FaultRule[],
    recording?: boolean,
    monitoring?: boolean,
  ): Promise<void>;
}
```

Keep Chrome-specific objects out of core. The first production vertical slice is:

Side Panel -> Background -> Network Adapter -> selected tab -> injected network behavior -> observed response.

The current flow is Side Panel -> runtime message -> background service worker -> `ChromeNetworkAdapter` ->
selected tab. The content script reports recorder events and runtime/unhandled rejection issues back to the
background. DevTools, popup, and options integration are not implemented.

For JSON Mutation in MVP 0.2, the adapter pauses both Fetch request and response stages. It reads a matched
response with `Fetch.getResponseBody`, delegates transformation to `packages/core`, and completes a changed
response with `Fetch.fulfillRequest`. Invalid, unreadable, non-JSON, and oversized bodies use response
passthrough. Unexpected adapter errors use best-effort continuation, but restricted pages or detached tabs
can still prevent a successful continuation.

Error Observatory derives grouped findings in the browser-neutral core from detected issues. The adapter
records successful injections while monitoring is active and attaches the nearest matching injection context
to later issues by request ID or a bounded time/origin heuristic. This is best-effort until a shared CDP
request identity is introduced.

Investigation notes are persisted as bounded text and optional JPEG data URLs under the same local runtime
state. Markdown formatting and PDF print markup are generated in the Side Panel; no report data is sent to
a server.

## Response sequences

The adapter queues sequence responses per rule in response interception order, with up to 16 pending
responses per rule. Further responses pass through until capacity returns. A step advances only after Chrome
fulfills a readable JSON response, including when the configured body equals the upstream body. A sequence
that reaches its last body or application limit continues the original responses for its matcher. An inactive
or reconfigured scenario discards its cursor. Queue jobs from earlier activations continue their paused
responses when the debugger remains attached.

## Target architecture (planned, not implemented)

```text
Side panel / future full workspace
  -> typed runtime client (shared contracts + runtime validation)
  -> background session coordinator (selected tab, generation, lifecycle)
     -> passive capture adapter (Network events, no Fetch pause for observation-only)
     -> transient sample cache (bounded per session, never persisted)
     -> injection adapter (Fetch/CDP, fail-open)
     -> diagnostic event store (metadata, bounded)
     -> configuration repository (chrome.storage.local, explicit projection)
  -> browser-neutral core (matching, mutation, diff, diagnostics, contracts)
Content script -> validated interaction/error events -> coordinator
```

These names describe responsibilities, not existing classes. Implement incrementally. Core is pure TS with no Chrome/DOM/storage dependencies. Extension owns all Chrome APIs; UI may use the runtime client only (existing chrome.runtime messaging is allowed). Shared contract validators reject untrusted input before accessing storage or runtime. Content script reports bounded metadata, never form values. Keep dev-chrome mock development-only. One debugger owner per session; explicit selected tab, navigation generation and request identity; no automatic tab switching. Passive capture should use Network-domain events and read eligible bodies without request pausing. The injection adapter continues every paused request on all error/stop paths where CDP permits. Stop clears pending operations and invalidates old generation; stale events must not mutate a new session.

### Contracts and data
- Current persisted key: faultlab.runtime. Explicitly project scenarios/settings and permitted investigation metadata; captured body/headers/variables are not persisted by default. Existing recorder metadata and explicit notes/screenshots remain local; migration and retention reviewed separately.
- Request identity: session + tab + CDP request ID (+ redirect/instance identity); grouping key = method + exact normalized endpoint + operation, not a substitute for unique identity. Distinguish original/modified response, response availability, status and timing.
- Proposed sample defaults: 256 KiB/sample, 4 MiB/session, 100 sample entries, depth 64; measure and revise in FL-004. Do not read unbounded bodies when size is known; CDP may already allocate a body, so post-read caps alone are not transport limits. Discard oversize/unsupported with explicit reason. Clear on user clear, session stop/detach or worker restart; navigation behavior explicit; UI copy must also be cleared. No real values in logs/artifacts.
- Rule outcome: candidate/matched/applied/skipped/error; distinguish no-op and successful fulfillment. Existing first-match semantics preserved until a separately reviewed change. Imported scenarios v1–3 remain supported; newer fields require version negotiation. Unknown formats fail closed.
- Do not persist whole captured sample as part of a rule; only explicit authored replacement values, with review for whole-body replacement and exports.
- Browser runtime can fail; UI surfaces errors and unavailable data, no synthetic success. All diagnostics correlate evidence, not proof of causation.
- Target UI modules: shell/shared controls, explorer, overrides, scenarios, diagnostics, test-lab, runtime client. Extract from main.tsx per slice, maintain existing build and tests.
- CI/static boundary checks are guardrails, not a complete security audit. See VALIDATION and DECISIONS.

### FL-001 contract boundaries
`shared/scenario-contract.ts` validates bounded, known scenario shapes for imports, runtime and persisted scenarios; `shared/messages.ts` validates each message envelope and its payload; `background/persisted-state.ts` normalizes persisted state and projects recorder/diagnostic fields. Legacy records without builtIn are normalized by default IDs. Unknown nested scenario fields are rejected rather than persisted. New or updated scenarios accept up to 500 rules (Recorder capacity); legacy persisted scenarios with more rules are retained rather than silently deleted, and require splitting before an oversized update; metadata arrays are bounded before normalization; the scenario collection itself is not truncated (avoid silent deletion of existing user configurations). Recorder-generated scenarios are checked against the same contract before persistence. Local storage remains faultlab.runtime. No additional Chrome permissions.

### FL-002 session lifecycle
SessionLifecycle owns an explicit in-memory tab identity, attachment token, generation and independent mode flags. Activating a different browser tab does not migrate rules. Start a new session only after stopping the existing one; active modes may coexist on the same target. Stop/close/detach invalidates old work and releases pending request timers. A restarted worker clears stale persisted activation rather than automatically reattaching. Existing recorder continues to use Fetch until FL-003 implements passive Network-domain discovery. Navigation invalidates pending body work and discovery data, but preserves per-activation rule limits. No permissions changed.

New activation resolves a single HTTP(S) target before applying rules; updates and stops cannot fall back to another active tab. Session screenshots use the pinned debugger target. The side panel polls a single session state while any mode is enabled, including injection-only sessions.

### FL-003 passive capture
Network.enable is used for discovery and recorder metadata independently of injection. Observation alone does not issue network emulation commands; reset is only needed after an actual throttle. Fetch.enable is used only while an injection scenario is active, and Fetch.disable is issued after pending delays and in-flight response work are released on deactivation. Runtime.enable is scoped to monitoring. PassiveCapture tracks distinct capture IDs and redirect hops; normalized endpoint + method + operation is a grouping key, not request identity. New recorded URLs omit query values/fragments; post data is inspected only for a bounded GraphQL operation name. No response bodies collected in this milestone. Records capped at 500, pending associations evicted with records and cleared on navigation/stop; optional status and completed duration persist with the existing metadata. Unknown duration/status remains absent. GraphQL GET/batch/persisted-query support is still FL-013. Legacy recorded URLs remain as stored.

### FL-004 transient response samples
ResponseSamples is a service-worker-only cache, disabled by default; opt-in is accepted only from an extension page during recording. Network.loadingFinished reads eligible JSON Fetch/XHR bodies using Network.getResponseBody (no Fetch pause). Request association starts after consent, with per-cache epoch invalidation on clear, navigation, stop and detach. Limits: 256 KiB UTF-8 per sample, 4 MiB raw sample bytes, 100 entries including pending/unavailable, depth 64, four concurrent body reads. Chromium Network buffers are capped separately; encoded bytes are an early conservative check, actual decoded bytes checked before JSON parsing. JS object/string overhead and CDP allocation mean these are not total heap bounds. No raw body appears in RuntimeState or persisted state, diagnostics or automatic exports. UI requests only selected samples, clears on stop/unmount/selection change and rechecks every 750 ms for eviction/clear/detach. Capture stays opted in on navigation/clear but previous samples are discarded; stop/detach/restart requires new consent. Unsupported MIME, invalid JSON, unavailable body, redirect, limit or busy state are explicit. Sample preview is read-only and reflects the browser-delivered response (may have been injected), not a guaranteed original backend body. No new permissions.

### FL-005 workspace shell
The side panel extracts a typed runtime client, a pure workspace state model, shared shell/navigation and RecorderPanel. Keep App as the owner of current runtime and editor state. The visible tool names are Explorer, Overrides, Scenarios and Diagnostics; existing view IDs remain stable. Explorer initially wraps the Recorder; default Scenarios remains until FL-006 replaces the temporary Explorer list. Capture, injection and monitoring indicators are independent. Shared CSS tokens define surface/text/accent/spacing, with responsive 2/4-column navigation and wide workspace header. Preserve legacy actions and editor semantics; no Chrome API or permission changes.

### FL-006 API Explorer
Explorer is the default view. Pure explorer-model groups metadata by normalized endpoint, method and named GraphQL operation; individual request IDs remain distinct. Search and filters apply only to the existing bounded metadata. Selecting an instance reads its existing opt-in transient sample using the request ID; no additional data collection or persistence. Metadata selection remains separate from multi-select scenario authoring; a selected request may remain visible in details while filtered from the list. Clearing history removes details. No extra permissions/dependencies.

### FL-007 JSON inspection
The selected transient sample is parsed locally and rendered as text in a bounded tree (4,000 nodes). Core derives pointers from own properties and rejects ambiguous literal wildcard and unsafe traversal keys. Array wildcard is an explicit choice; existing mutation grammar is unchanged. Raw JSON remains available in a collapsed disclosure. No persistence or extra permissions.

### FL-008 visual authoring
The selected JSON tree node opens a local typed editor. The pure visual draft builder validates a contextual mutation and exact request matcher; actual before/after uses the existing core engine. Only the authored mutation and matcher are handed to the existing advanced scenario dialog, never the captured original or preview output. No new runtime messages, dependencies or permissions.

For exact visual matchers the adapter correlates Network metadata with Fetch pauses using the network request ID and matching normalized endpoint/method. Network resource classification is preferred to match the Recorder; missing operation metadata may fall back to the correlated operation name. Store only bounded metadata, never POST data. Clear on completion, failure, navigation and detach.

### FL-009 rule feedback
Session-local aggregate counts and fixed reason codes, no response values or request URLs. The adapter records matches at each action's interception stage, skipped rules (including earlier eligible rule and limit), and applied only after successful CDP operation; throttle is configuration-level. Sequence steps still advance after successful fulfillment even if replacement equals original. The snapshot uses a separate extension-page-only runtime message and never enters persisted state or reports. Potential overlap is conservative and does not change precedence; only first 20 pairs are reported. Counts reset on activation/configuration changes/detach, not recording or monitor toggles. Up to 500 rule rows.

### FL-010 release stabilization
Scenario-file parsing and minimum-format serialization are shared and preserve versions 1–3. The UI displays the manifest version, and observed choices remain separate from editable manual inputs. Selecting an observed endpoint uses exact matching. No new permissions or persistence.

### FL-011 scenario composition
Core copies selected rules in saved scenario order, then original rule order (not click order), with separate deep copies and fresh scenario/rule IDs; duplicate copies all rules and retains the description. Selection is scoped to the source scenario and rule ID, so legacy IDs reused across saved scenarios remain distinguishable. The Side Panel presents a snapshot of saved scenarios, a bounded selection preview and a conservative overlap warning; it opens the existing independent draft editor rather than saving or activating. Existing create/import/export contracts and format versions 1–3 remain unchanged. No new Chrome permissions, dependencies or persistence schemas.
