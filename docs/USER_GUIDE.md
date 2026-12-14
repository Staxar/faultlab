# FaultLab 0.3.0 candidate — user guide

## Install locally
Run `pnpm install --frozen-lockfile`, `pnpm build`, then load `apps/extension/dist` via chrome://extensions (Developer mode → Load unpacked). Open your HTTP(S) app tab and the FaultLab side panel. Check the version in the header. The Vite UI uses synthetic data and cannot validate real traffic.

## Capture → Inspect → Modify → Verify
1. Select the app tab; in Explorer choose Start recording. Recording alone does not inject faults.
2. Enable response capture only if you are comfortable viewing the app's JSON. Repeat the request; earlier requests may not have a sample.
3. Filter or search by endpoint, method or operation, then inspect an individual request. Search or expand the JSON tree and select a field. For arrays choose a specific index or explicitly select all matching items.
4. Choose Modify selected field, set the operation and type, enter a replacement, Preview change, then Review and save override. Review the exact matcher before saving. Only the authored rule is stored.
5. Activate the saved scenario and repeat the app request. Rule feedback separates matches, confirmed browser actions, skipped results and errors. Earlier eligible rules take precedence; overlap warnings are conservative.
6. Stop scenario to restore original responses. Stop recording or disable capture to clear response samples. Clear recorder history separately when needed.

## Advanced editing
Use Overrides → New override or a recipe. The observed dropdowns select exact endpoints, operation names and discovered pointers. Manual inputs remain editable; when no options exist, use manual entry or observe more traffic. For JSON paths, empty means the root; escape slash as ~1 and tilde as ~0. Review before sharing. Scenario JSON formats 1–3 remain supported, and importing creates a new editable copy.

## Troubleshooting and privacy
- Restricted browser pages cannot be debugged; use an ordinary HTTP(S) tab.
- Only one app tab owns the session. Stop before switching; external debugger detach requires explicit restart.
- For missing JSON, enable capture before repeating the request. Non-JSON, oversized, invalid or evicted samples are unavailable; 256 KiB per sample, 100 entries and 4 MiB total retained. Clearing/navigation/stop/detach/restart remove samples.
- If a rule matches but is not applied, inspect its skip/error reason, probability, application limit and overlapping rules. An unchanged response is not a successful mutation.
- Reports and screenshots may contain application details. Samples are not automatically persisted or exported, but explicitly authored replacement values are saved. Review [privacy](../PRIVACY.md).

## Release acceptance
The manual capture-ready workflow target is under 30 seconds; this is a usability target, not a measured human result. Run the full validation gate and review screenshots at 320, 480 and 960 px before approving a release. No store publication or tagging is implied by candidate version metadata.
