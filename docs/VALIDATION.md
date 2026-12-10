# Validation and Definition of Done

## Run locally
Node 22 recommended (20+ existing baseline), pnpm 10.15.0, Chromium. From clean checkout:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm validate:plan
pnpm validate:architecture
pnpm validate:iteration FL-000
# after approved advancement: pnpm validate:iteration
```

The last command runs static checks and their own node:test regression suite, workspace typecheck, full Vitest (JSON evidence), production build and full Playwright (JSON + HTML report). CI installs Chromium with OS deps and runs the same command. No extra packages for this planning gate. FL-001 adds `pnpm lint` (versioned TypeScript AST rules: no debugger statements, direct dynamic code or blanket typecheck suppression) and `pnpm typecheck:tests` (strict test and Playwright config typechecking). The gate requires both to actually run. These targeted rules complement architecture checks; they are not a full general-purpose linter or security audit. No dependency or lockfile changes.

## Acceptance evidence
iterations.json is the executable registry. Future titles contain unique markers such as [FL-003-01]; put the exact marker in the actual test title. Unit/integration evidence uses Vitest; browser evidence uses Playwright. A browser check marked suite: real must live in e2e/network.pw.ts, e2e/extension.pw.ts or e2e/real-*.pw.ts; the gate checks the reporter file path, not whether the test truly drives CDP. Review that behavior explicitly. Include assertions for positive/negative behavior, error path, cleanup and security as appropriate. Never add an empty assertion, skip, expected failure or a test whose only purpose is its marker. Gate checks the **executed reporter results**, rejects missing/duplicate markers, skipped/failed/flaky checks and non-green suites; it cannot judge assertion quality, actual CDP usage, or visual quality — review code and logs. Existing FL-000 evidence references actual baseline test names. All completed + active milestones are checked every run, not only new tests. The command refuses future milestones whose dependencies are not recorded as accepted. The CI default validates progress.json active iteration. Work in progress PRs may fail until all acceptance evidence exists; don't weaken the registry to make them green.

## Completion checklist (each milestone)
1. Read AGENTS, architecture, decisions, status and milestone. Recheck master/PRs; avoid concurrent scope.
2. Scope implementation to the iteration; add actual regression tests before marking done. Test contracts at message, persistence and core boundaries when touched. Update versioned schemas/fixtures for changes.
3. All automated checks from above pass on the current head; no omitted, skipped or failing required checks. Record actual test counts/log links; screenshots from synthetic data only.
4. Inspect PR diff, verify every named criterion and manual review (screenshots at requested widths, keyboard, security, performance as relevant). For UX test artifacts, review visually and record findings, not simply screenshot presence. A real network fixture must verify response and server-side behavior; mocks are insufficient.
5. Update STATUS with changes, limitations, next milestone and evidence. Merge via PR only after green required CI for exact head SHA and review; no bypass. No direct master changes.
6. Only after merge and verified CI, start the next implementation branch. In that branch, record the previous completed entry in progress.json with id, merged commit SHA, CI run URL and review summary; set active to the next dependency-ready milestone. Include this progress update atomically in the next implementation PR, not as a separate advancement-only PR (the new gate requires the new tests). Until then master retains the last gated milestone and STATUS describes its next step. After the final milestone, a completion-only PR can set active to null with all completion evidence. This is human/agent review evidence; the script validates structure, order and test results, not authenticity of GitHub URLs or approval. Verify URLs/head/merge manually. Never invent completion evidence. Re-run all gates after advancing.

## Validation layers
- Core: typed mutation/matching/normalization, malformed JSON/pointers, prototypes, limits, deterministic state, positive and negative cases.
- Integration: runtime boundary payload validation, persistence projection/migrations, coordinator/adapter contracts with controllable fakes and failure paths; verify real Chrome separately.
- E2E: build unpacked extension, synthetic local server, actual Chromium Fetch/XHR/GraphQL, no cross-tab leakage, restoration and cleanup. UI mock for layout and authoring only; future real UI-to-network path required.
- Static: strict TypeScript, AST import/global boundary guard; FL-001 adds lint and test typechecking; inspect manifest diffs for permission changes.
- Privacy: synthetic sentinel secrets never persisted/logged/exported without explicit authoring; inspect chrome.storage.local and generated artifacts; bounded data and fail-open.
- Manual: screenshot artifact review, keyboard and layout, usability target, release review, external permissions/cost approvals. Automation cannot establish all of these; keep iteration open until reviewed.
- Future performance: reproducible fixture baselines and explicit budgets before implementing; record machine/browser and p95/peak sample bytes; do not claim performance from a single timing sample.

## Failure protocol
Fix failing tests; do not skip or reduce assertions. If browser installation or connector fails, record exact error, leave PR unmerged and retain active milestone. A green plan-only validation is not a feature pass. Never publish or introduce costs without approval.
