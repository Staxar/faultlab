# Browser testing

Node 22, pnpm 10.15.0. Run pnpm install --frozen-lockfile, pnpm typecheck, pnpm test and pnpm build. Then pnpm add -Dw -E @playwright/test@1.58.2, pnpm exec playwright install chromium, pnpm exec playwright test. The temporary exact-version installation modifies the local package manifest and lockfile; commit a verified generated lockfile and remove the CI bootstrap step in a follow-up before merging. Do not treat this draft as reproducible until that is done.

UI tests run the Vite Chrome mock at /sidepanel.html; the extension smoke test loads dist in a separate persistent Chromium context. The latter does not prove actual request interception. Next add a local fixture server for Fetch/XHR and mutation assertions. GitHub Actions uploads HTML/JSON, screenshots and failed traces for review. Only synthetic data may appear in artifacts.

See [Data Overrides roadmap](data-overrides-roadmap.md).
