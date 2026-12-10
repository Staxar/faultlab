# FaultLab roadmap

1. **Data Overrides 2.0.** The scenario editor and recorder support custom JSON overrides. Follow up with richer live match diagnostics and broader GraphQL request formats. See [the data override design](data-overrides-roadmap.md).
2. **Testing and stability.** Maintain real Chromium coverage for Fetch/XHR, operation matching, concurrent limits and restoration. Extend lifecycle coverage to debugger detachment and tab changes during in-flight requests.
3. **Side panel.** Give Scenarios, Data Overrides, Network Recorder and Error Observatory separate views with an always-visible active scenario and stop control. Verify keyboard interaction and narrow layouts in Playwright. Add Test Lab and Settings when each has a distinct workflow.
4. **Scenario reuse.** Start with versioned local scenario import/export and review of potentially sensitive matchers and replacement data before export. Then evaluate deterministic response sequences and automated regression scenarios. Design replay around side effects and explicit user intent before exposing it.
