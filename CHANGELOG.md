# Changelog

All notable FaultLab changes are documented here.

## Unreleased — 0.3.0 candidate

- Passive API Explorer, session-scoped opt-in response samples, typed JSON tree, visual response overrides and per-rule feedback.
- Visible observed endpoint, operation and JSON Pointer dropdowns alongside manual inputs; improved keyboard focus and release version display.
- Compatibility with scenario formats 1–3; local privacy guidance and real Chromium regression suite.

- Serve ordered JSON response bodies for matching requests, with upstream responses restored after the sequence ends.
- Copy editable starter recipes for checkout retry, empty catalogs, out-of-stock products and polling.

- Set custom JSON values, add missing object properties, edit and append array items, or replace a complete JSON response while preserving its status.
- Preview ordered response operations against a local sample and open an override draft from selected recorded API requests.
- Enforce response application limits across concurrent requests and preserve the original bytes for no-op mutations.
- Switch between dedicated scenario, override, recorder and observatory views while keeping a stop control visible.
- Import and export local, versioned scenario JSON. Imported configurations open as editable copies.
- Match exact HTTP(S) origins and paths in recorder-created overrides, with editable URL matching modes.
- Release pending request delays and timeouts on scenario deactivation while monitoring remains active.

## [0.2.1] - 2026-09-14

### Fixed

- screenshot capture now falls back to Chrome Debugger capture when `activeTab` is not available;
- closed recorder and error-monitoring tabs are cleaned up without leaving stale runtime sessions;
- repeated Side Panel refreshes no longer reset per-rule application limits;
- runtime messages reject oversized and malformed data before persistence.

### Release

- added Chrome Web Store privacy-policy and listing preparation;
- updated local data-use disclosure for Chrome Web Store review.

## [0.2.0] - 2026-08-26

### Added

- local custom scenarios with multiple rules;
- per-request application limits and broad-matcher confirmation;
- local network recorder with navigation, click, and form-change timeline;
- local error monitoring for console, network, runtime, and unhandled Promise failures;
- Error Observatory findings with best-effort injection correlation and filters;
- investigation notes and optional visible-tab screenshot evidence;
- local Markdown export and print-friendly PDF reports;
- request timeout action with a bounded 100-60000 ms interval;
- Vitest regression coverage for browser-independent core behavior.

### Security and behavior

- runtime state remains under `faultlab.runtime` in Chrome local storage;
- recorder, monitoring, notes, and evidence are bounded and scoped to one selected tab;
- request bodies, form values, and response bodies are not persisted by these features;
- Markdown export applies basic token/query redaction, but exported files and screenshots still require review before sharing.

### Known limitations

- injection correlation is best-effort across Chrome DevTools Protocol event types;
- PDF export uses the browser print dialog and its `Save as PDF` action;
- Browser Chaos, UI Chaos, Auto Chaos, DOM/performance detection, rich redaction, DevTools, CLI, integrations, and team workflows are not included;
- release still requires manual Chrome verification because no end-to-end browser test suite is configured.

## [0.1.0] - First public release

The initial release included network chaos, JSON response mutation, built-in preset configuration, and endpoint/GraphQL/JSON field discovery. See `docs/releasing.md` for the original release scope.
