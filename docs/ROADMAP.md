# FaultLab roadmap

1. **Data Overrides 2.0.** The scenario editor and recorder support custom JSON overrides. Follow up with richer live match diagnostics and broader GraphQL request formats. See [the data override design](data-overrides-roadmap.md).
2. **Testing and stability.** Maintain real Chromium coverage for Fetch/XHR, operation matching, concurrent limits and restoration. Extend lifecycle coverage to debugger detachment and tab changes during in-flight requests.
3. **Side panel.** The four main workflows have dedicated views and a persistent stop control. Extend keyboard and narrow-layout checks as the tools grow. Add Test Lab and Settings when each has a distinct workflow.
4. **Scenario reuse.** Version 1 JSON import/export supports sharing a single configuration and reviewing imported copies before saving. Keep scenario files local and review matchers and replacement values before sharing.
5. **Request matching.** Recorder-created overrides use exact origin and path. Manual rules can use either exact endpoints or URL substrings. Expand GraphQL matching to named GET operations if callers need that transport.
6. **Next implementation step.** Define a bounded, ordered sequence of replacement bodies for a response rule. Specify the behavior after the last body, reserve sequence positions across concurrent requests, and reset the cursor on reactivation. Add core and Chromium coverage for the sequence, a concurrent request pair and restoration.
7. **Later product work.** Evaluate scenario composition and automated regression scenarios after response sequences. Design replay around side effects and explicit user intent. Build on local investigation reports and validate redaction before any workflow integrations.
