# Browser testing

Node 22, pnpm 10.15.0. Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm exec playwright install chromium`, and `pnpm exec playwright test`. CI uses Ubuntu 24.04 and Playwright 1.58.2 pinned in the manifest and lockfile.

UI tests run the Vite Chrome mock; real Chromium tests load the built extension and exercise HTTP 500 injection, JSON field removal and restoration against a local fixture. CI run 48407419114 passed 13 unit and 6 browser tests. GitHub Actions uploads reports, screenshots and failed traces. Only synthetic data may appear in artifacts.

The Chromium network fixture also covers precise overrides on Fetch and XHR, named GraphQL
operation matching, exact endpoint isolation and query tolerance, status preservation, concurrent one-shot limits, finite and continuous rules,
reactivation and restoration. It also checks that deactivation releases a pending timeout while
Error Observatory is attached and that monitoring changes preserve rule limits. Mocked UI tests cover recorder-to-editor creation, preview and JSON
validation, keyboard focus at narrow widths, and scenario export/import for both file versions. See [STATUS.md](STATUS.md)
for the current validation result.

## Current delivery gate

See [VALIDATION.md](VALIDATION.md) for executable iteration checks, exact-head CI and acceptance evidence. The 23 unit / 12 Playwright baseline is recorded in STATUS; older counts above are historical.
