# FaultLab

Browser extension for controlled failure injection in web applications.

## Starter MVP

- Chrome/Chromium Manifest V3
- React + Vite side panel
- Background service worker
- Browser-independent rule engine
- Backend Down / Slow Network / Offline / Bad Data presets
- JSON response mutation for Fetch/XHR requests
- Local runtime state

## Requirements

- Node.js 20+
- pnpm 10+
- Chrome/Chromium

## Run

```bash
pnpm install
pnpm dev
```

For local UI work, open `http://127.0.0.1:5173/sidepanel.html`. If that port is already in use, Vite
prints the next available port, for example `http://127.0.0.1:5174/sidepanel.html`.

The Vite page runs with a development-only Chrome API mock, so scenarios, recorder data, error findings,
notes, screenshots, and exports can be exercised without loading an unpacked extension. This mode uses
sample local data and does not intercept real browser requests. For real Chrome Debugger behavior, build
and load `apps/extension/dist` from `chrome://extensions` -> Load unpacked.

## Build

```bash
pnpm build
pnpm typecheck
```

## Current Status

The 0.3.0 candidate is under validation and has not been published. The primary workflow is Explorer → optional response capture → inspect JSON → Modify selected field → preview → save and activate → verify Rule feedback. See the [user guide](docs/USER_GUIDE.md).

The first public release was `0.1.0`. Version `0.2.0` added local custom scenario CRUD, per-request application limits, broad-matcher confirmation, a bounded request timeout action, a network recorder with a local journey timeline, local error detection, Error Observatory findings, investigation notes, screenshots, and local Markdown/PDF export. Version `0.2.1` fixes screenshot capture fallback and runtime session cleanup. Non-JSON or unreadable responses pass through unchanged.

Custom scenario CRUD is available in the development branch after `0.1.0`: create, edit, persist, and delete local scenarios with one or more rules. Multi-tab orchestration, richer redaction, and advanced Error Observatory analysis remain planned for future updates.

## Data Overrides

Open **Data Overrides** in the side panel to create a rule, or select captured Fetch/XHR traffic in
**Network Recorder** and choose **Create data override from selected API requests**. Match the endpoint,
method and, when needed, a named GraphQL operation in a JSON POST. Recorder-created overrides match the
exact origin and path while allowing query parameters to vary. Manual rules can also match URL substrings.
A blank application limit keeps the
override active until stopped. Set a limit of 1 or more to cap successful applications per activation.

Use **Set JSON value** with `/price` and `0` to simulate a free item, or set `/availability` to `false`.
A blank pointer replaces the entire JSON response. A missing object field can be added under an existing
parent. Paths such as `/items/0`, `/items/-` and `/items/*` target an element, append to an array or target
all elements. Operations run in list order. Use **Preview before and after** to test them against a sample
within the editor, then save and activate the scenario on the application tab.

Choose **Response sequence** as the rule action to use 2–20 whole JSON bodies in order. For example,
return `{"state":"pending"}` followed by `{"state":"ready"}` to exercise a polling flow. Matching JSON
responses consume entries in interception order. When the rule reaches the end of the sequence or its
application limit, it passes through the upstream response. Stop and reactivate the scenario to start again.

Open **Scenario recipes** in **Scenarios** or **Data Overrides** to start with a checkout retry,
empty catalog, out-of-stock product or polling example. A recipe opens as an editable draft with a
placeholder endpoint. Replace that endpoint with your app’s URL and save the draft before activating it.

Use **Export JSON** in the scenario editor to download a reusable configuration. **Import JSON** opens a
separate custom draft for review before saving. Exported files contain configured matchers and replacement
values. Review these fields before sharing.

## Release

The 0.3.0 candidate is not yet tagged or published. See [CHANGELOG.md](CHANGELOG.md) for the `0.2.1` scope and [docs/releasing.md](docs/releasing.md) for the release checklist and Chrome Web Store publication steps.

## Project delivery

See [product](docs/PRODUCT.md), [roadmap](docs/ROADMAP.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md), [architecture](docs/architecture.md), [decisions](docs/DECISIONS.md) and [validation](docs/VALIDATION.md). Run `pnpm validate:iteration` after installing Chromium. The active milestone is recorded in [progress.json](docs/progress.json).
