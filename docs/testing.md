# Browser testing

Node 22, pnpm 10.15.0. Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm exec playwright install chromium`, and `pnpm exec playwright test`. CI uses Ubuntu 24.04 and Playwright 1.58.2 pinned in the manifest and lockfile.

UI tests run the Vite Chrome mock; real Chromium tests load the built extension and exercise HTTP 500 injection, JSON field removal and restoration against a local fixture. CI run 48407419114 passed 13 unit and 6 browser tests. GitHub Actions uploads reports, screenshots and failed traces. Only synthetic data may appear in artifacts.

Next: verify frozen installation with the committed lockfile; expand coverage for XHR, GraphQL and custom values. See [Data Overrides roadmap](data-overrides-roadmap.md).
