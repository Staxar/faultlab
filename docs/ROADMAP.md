# FaultLab roadmap

Canonical planning and delivery sources:

- [PRODUCT.md](PRODUCT.md) — product, workflows, risks and scope.
- [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) — detailed ordered milestones.
- [iterations.json](iterations.json) — executable acceptance registry; [progress.json](progress.json) — active/completed milestones.
- [architecture.md](architecture.md), [DECISIONS.md](DECISIONS.md), [VALIDATION.md](VALIDATION.md) — architecture and gates.
- [STATUS.md](STATUS.md) — implemented history and evidence, not a second roadmap.

Baseline: master `3eb5febc474fadc8c4557f6091bc594fdc07b659`, PRs #18–24 merged; [quality run](https://github.com/Staxar/faultlab/actions/runs/48622113393) passed 23 Vitest and 12 Playwright tests. Version remains 0.2.1. This is verified historical CI evidence, not proof of planned features.

| Release | Iterations | Goal |
|---|---|---|
| 0.3.0 | FL-000–FL-010 | Delivery foundation, passive capture, Explorer, visual overrides, UX |
| 0.4.0 | FL-011–FL-018 | Composition, diff, GraphQL, advanced debugging |
| 0.5.0 | FL-019–FL-021 | Diagnostics, timeline, reports |
| 0.6.0 | FL-022–FL-024 | Resilience Test Lab and regression export |
| 0.7.0 | FL-025–FL-027 | Local utilities, flags, full workspace |
| 0.8.0 | FL-028 | AI-ready evidence and approved optional analysis |
| 1.0.0 | FL-029 | Release candidate |
| 1.0+ | FL-030 | Team/commercial discovery, conditional |

Prioritize the capture → inspect → modify → verify workflow over feature breadth. WebSocket, accessibility scanner, multi-tab orchestration, external integrations, billing and publishing are explicitly deferred pending scope/permission review; do not silently implement them. See the [product backlog](PRODUCT.md). Historical notes in apps/extension/.github/docs are reference only; root docs supersede their plans. No production publication or paid services without owner approval.
