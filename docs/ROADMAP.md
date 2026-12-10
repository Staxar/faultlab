# FaultLab roadmap

1. **Data Overrides 2.0.** The scenario editor and recorder support custom JSON overrides. Follow up with richer live match diagnostics and broader GraphQL request formats. See [the data override design](data-overrides-roadmap.md).
2. **Testing and stability.** Maintain real Chromium coverage for Fetch/XHR, operation matching, concurrent limits and restoration. Pending delays and timeouts are released on deactivation with monitoring still running. Extend coverage to debugger detachment and tab changes during in-flight requests.
3. **Side panel.** The four main workflows have dedicated views and a persistent stop control. Extend keyboard and narrow-layout checks as the tools grow. Add Test Lab and Settings when each has a distinct workflow.
4. **Scenario reuse.** Version 1 JSON import/export supports sharing a single configuration and reviewing imported copies before saving. Keep scenario files local and review matchers and replacement values before sharing.
5. **Request matching.** Recorder-created overrides use exact origin and path. Manual rules can use either exact endpoints or URL substrings. Expand GraphQL matching to named GET operations if callers need that transport.
6. **Response sequences.** Reusable rules apply an ordered list of JSON response bodies and restore upstream data when exhausted. The sequence resets on reactivation.
7. **Scenario recipes.** The library can draft examples for checkout retry, an empty catalog, an out-of-stock product and polling. Each copy is editable with its own local scenario ID.
8. **Next implementation step.** Add a way to copy a saved scenario into a new draft and selectively bring in rules from another saved scenario. Assign fresh rule IDs, preserve the displayed rule order, and test that saving the draft does not change either source scenario or the active scenario.
9. **Later product work.** Evaluate automated regression scenarios after composition. Design replay around side effects and explicit user intent. Build on local investigation reports and validate redaction before any workflow integrations.
