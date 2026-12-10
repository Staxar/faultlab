# FaultLab roadmap

1. **Data Overrides 2.0.** The scenario editor and recorder support custom JSON overrides. Follow up with richer live match diagnostics and broader GraphQL request formats. See [the data override design](data-overrides-roadmap.md).
2. **Testing and stability.** Maintain real Chromium coverage for Fetch/XHR, operation matching, concurrent limits and restoration. Extend lifecycle coverage to debugger detachment and tab changes during in-flight requests.
3. **Side panel.** The four main workflows have dedicated views and a persistent stop control. Extend keyboard and narrow-layout checks as the tools grow. Add Test Lab and Settings when each has a distinct workflow.
4. **Scenario reuse.** Version 1 JSON import/export supports sharing a single configuration and reviewing imported copies before saving. Keep scenario files local and review matchers and replacement values before sharing.
5. **Next implementation step.** Add an optional exact origin-and-path matcher to `RequestMatcher` while keeping existing substring rules compatible. Use the exact matcher for new Recorder-generated overrides, then add core tests for neighboring paths and origins and a Chromium test for two endpoints with the same prefix.
6. **Later product work.** Evaluate deterministic response sequences, composition and automated regression scenarios after exact matching. Design replay around side effects and explicit user intent. Build on local investigation reports and validate redaction before any workflow integrations.
