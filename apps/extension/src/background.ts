import {
  defaultScenarios,
  createScenarioFromRecordedRequests,
  validateScenario,
  type InvestigationNote,
  type Scenario,
  type RuntimeMessage,
  type RuntimeState,
} from "@faultlab/core";
import { ChromeNetworkAdapter } from "./background/network-adapter";
import { isRuntimeMessage } from "./shared/messages";
import { isScenarioPayload, MAX_RULES } from "./shared/scenario-contract";
import { normalizeRuntimeState } from "./background/persisted-state";

const KEY = "faultlab.runtime";
const MAX_NOTES = 20;
const MAX_SCREENSHOT_CHARS = 800_000;
const networkAdapter = new ChromeNetworkAdapter();
let stateOperation = Promise.resolve();

async function getState(): Promise<RuntimeState> {
  const stored = await chrome.storage.local.get(KEY);
  let storedState = normalizeRuntimeState(stored[KEY]);
  if (storedState) {
    networkAdapter.restoreRecordedRequests(
      storedState.recorder.requests,
      storedState.recorder.events,
    );
    networkAdapter.restoreDetectedIssues(
      storedState.errorMonitor.issues,
      storedState.errorMonitor.injections,
    );
    await networkAdapter.verifyAttachment();
    if (networkAdapter.attachedTabId === null && (storedState.enabled || storedState.recorder.active || storedState.errorMonitor.active)) {
      storedState = idleState(storedState);
    }
    const liveState = {
      ...storedState,
      recorder: storedState.recorder.active
        ? {
            ...storedState.recorder,
            requests: networkAdapter.getRecordedRequests(),
            events: networkAdapter.getRecordedEvents(),
          }
        : storedState.recorder,
      errorMonitor: storedState.errorMonitor.active
        ? {
            ...storedState.errorMonitor,
            issues: networkAdapter.getDetectedIssues(),
            injections: networkAdapter.getFaultInjections(),
          }
        : storedState.errorMonitor,
    };
    if (JSON.stringify(stored[KEY]) !== JSON.stringify(liveState)) {
      await chrome.storage.local.set({ [KEY]: liveState });
    }
    return liveState;
  }
  const state: RuntimeState = {
    enabled: false,
    activeScenarioId: null,
    scenarios: defaultScenarios,
    recorder: { active: false, tabId: null, requests: [], events: [] },
    errorMonitor: {
      active: false,
      tabId: null,
      issues: [],
      injections: [],
      notes: [],
    },
  };
  await chrome.storage.local.set({ [KEY]: state });
  return state;
}

function idleState(state: RuntimeState): RuntimeState {
  return {
    ...state, enabled: false, activeScenarioId: null,
    recorder: { ...state.recorder, active: false, tabId: null, requests: networkAdapter.getRecordedRequests(), events: networkAdapter.getRecordedEvents() },
    errorMonitor: { ...state.errorMonitor, active: false, tabId: null, issues: networkAdapter.getDetectedIssues(), injections: networkAdapter.getFaultInjections() },
  };
}

async function selectedTab(): Promise<number | undefined> {
  const tab = (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  return tab?.url && /^https?:/.test(tab.url) ? tab.id : undefined;
}

async function syncNetwork(state: RuntimeState, tabId?: number, forceReset = false): Promise<void> {
  const scenario = state.scenarios.find(
    (candidate) => candidate.id === state.activeScenarioId,
  );
  if (
    (!state.enabled || !scenario) &&
    !state.recorder.active &&
    !state.errorMonitor.active
  ) {
    await networkAdapter.stop();
    return;
  }

  const activeTabId =
    networkAdapter.attachedTabId ??
    (state.recorder.active ? state.recorder.tabId : null) ??
    (state.errorMonitor.active ? state.errorMonitor.tabId : null) ??
    tabId;
  if (activeTabId == null) {
    throw new Error("Select an HTTP(S) tab before starting a session");
  }

  await networkAdapter.applyRules(
    activeTabId,
    state.enabled ? scenario?.rules ?? [] : [],
    state.recorder.active,
    state.errorMonitor.active,
    state.enabled ? state.activeScenarioId ?? undefined : undefined,
    forceReset,
  );
}

chrome.runtime.onInstalled.addListener(() => {
  void getState().catch((error) =>
    console.warn("FaultLab could not initialize state", error),
  );
});
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.windowId != null)
    await chrome.sidePanel.open({ windowId: tab.windowId });
});
// A tab activation is not permission to move injection to a different target.
// Detach/close ends the session; GET_STATE also fails closed after worker restart.
function reconcileSessionEnd(tabId: number): void {
  const operation = stateOperation.then(async () => {
    if (networkAdapter.attachedTabId === tabId) await networkAdapter.stop();
    if (networkAdapter.attachedTabId === null) await getState();
  });
  stateOperation = operation.then(() => undefined, error => {
    console.warn("FaultLab could not reconcile the closed session", error);
  });
}
chrome.debugger.onDetach.addListener(source => {
  if (source.tabId != null) {
    // Adapter listener has already invalidated this attachment. Do not stop a
    // newer session that might have been started before this queued task.
    const operation = stateOperation.then(async () => {
      if (networkAdapter.attachedTabId === null) await getState();
    });
    stateOperation = operation.then(() => undefined, error => {
      console.warn("FaultLab could not reconcile debugger detach", error);
    });
  }
});
chrome.tabs.onRemoved.addListener(reconcileSessionEnd);
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading")
    networkAdapter.clearDiscoveredData(tabId);
});

chrome.runtime.onSuspend.addListener(() => {
  void networkAdapter.stop();
});

chrome.runtime.onMessage.addListener(
  (message: unknown, sender, sendResponse) => {
    if (!isRuntimeMessage(message)) {
      sendResponse({ ok: false, error: "Invalid message" });
      return false;
    }

    const typedMessage = message as RuntimeMessage;
    const operation = stateOperation.then(async () => {
      const state = await getState();
      if (typedMessage.type === "GET_STATE") {
        if (state.recorder.active || state.errorMonitor.active) {
          const liveState = {
            ...state,
            errorMonitor: {
              ...state.errorMonitor,
              issues: networkAdapter.getDetectedIssues(),
              injections: networkAdapter.getFaultInjections(),
            },
          };
          return { ok: true, state: liveState };
        }
        return { ok: true, state };
      }
      if (typedMessage.type === "GET_RULE_FEEDBACK") {
        if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return {ok:false,error:"Extension page required"};
        return {ok:true,feedback:networkAdapter.getRuleFeedback()};
      }
      if (typedMessage.type === "GET_DISCOVERED_DATA") {
        return { ok: true, discovered: networkAdapter.getDiscoveredData() };
      }
      if (typedMessage.type === "GET_SAMPLE_STATUS" || typedMessage.type === "SET_SAMPLE_CAPTURE" ||
          typedMessage.type === "GET_RESPONSE_SAMPLE" || typedMessage.type === "CLEAR_RESPONSE_SAMPLES") {
        // Content scripts/web pages cannot read samples or opt in on behalf of the user.
        if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return {ok:false,error:"Extension page required"};
        if (typedMessage.type === "SET_SAMPLE_CAPTURE") {
          if (typedMessage.enabled && (!state.recorder.active || networkAdapter.attachedTabId === null)) return {ok:false,error:"Start recording first"};
          networkAdapter.setSampleCapture(typedMessage.enabled);
        }
        if (typedMessage.type === "CLEAR_RESPONSE_SAMPLES") networkAdapter.clearResponseSamples();
        if (typedMessage.type === "GET_RESPONSE_SAMPLE") return {ok:true,sample:networkAdapter.getResponseSample(typedMessage.requestId)};
        return {ok:true,sampleCaptureEnabled:networkAdapter.sampleCaptureEnabled};
      }
      if (typedMessage.type === "CAPTURE_SCREENSHOT") {
        try {
          let tab: chrome.tabs.Tab | undefined;
          const preferredTabId = networkAdapter.attachedTabId;
          if (preferredTabId != null) {
            try {
              tab = await chrome.tabs.get(preferredTabId);
            } catch {
              return { ok: false, error: "The session tab is no longer available" };
            }
          }
          if (!tab) {
            tab = (
              await chrome.tabs.query({ active: true, currentWindow: true })
            )[0];
          }
          if (!tab?.id || tab.windowId == null) {
            return { ok: false, error: "No active tab to capture" };
          }
          if (!tab.url?.startsWith("http")) {
            return {
              ok: false,
              error: "Screenshots are available on HTTP(S) pages only",
            };
          }
          let screenshotDataUrl: string;
          try {
            // captureVisibleTab captures the foreground tab, not a tab ID.
            // A pinned session must never capture another tab's visible content.
            if (preferredTabId !== null) {
              screenshotDataUrl = await networkAdapter.captureScreenshot(tab.id);
            } else {
              screenshotDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 70 });
            }
          } catch (captureError) {
            try {
              screenshotDataUrl = await networkAdapter.captureScreenshot(tab.id);
            } catch (debuggerCaptureError) {
              const captureMessage =
                captureError instanceof Error
                  ? captureError.message
                  : "Chrome denied visible-tab capture";
              const debuggerMessage =
                debuggerCaptureError instanceof Error
                  ? debuggerCaptureError.message
                  : "Chrome debugger screenshot capture failed";
              return {
                ok: false,
                error: `${captureMessage}. ${debuggerMessage}`,
              };
            }
          }
          if (screenshotDataUrl.length > MAX_SCREENSHOT_CHARS) {
            return {
              ok: false,
              error: "Screenshot is too large to store locally",
            };
          }
          return { ok: true, screenshotDataUrl };
        } catch (error) {
          return {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Could not capture the selected tab",
          };
        }
      }
      if (typedMessage.type === "RECORD_EVENT") {
        if (!state.recorder.active || sender.tab?.id == null) {
          return { ok: false, error: "Recorder is not active" };
        }
        if (!networkAdapter.recordEvent(sender.tab.id, typedMessage.event)) {
          return { ok: false, error: "Event came from a different tab" };
        }
        const next = {
          ...state,
          recorder: {
            ...state.recorder,
            requests: networkAdapter.getRecordedRequests(),
            events: networkAdapter.getRecordedEvents(),
          },
        };
        await chrome.storage.local.set({ [KEY]: next });
        return { ok: true, state: next };
      }
      if (typedMessage.type === "REPORT_ISSUE") {
        const tabId = sender.tab?.id;
        if (!state.errorMonitor.active || tabId == null) {
          return { ok: false, error: "Error monitoring is not active" };
        }
        if (tabId !== state.errorMonitor.tabId) {
          return { ok: false, error: "Issue came from a different tab" };
        }
        if (!networkAdapter.recordReportedIssue(tabId, typedMessage.issue)) {
          return { ok: false, error: "Error monitor is not attached" };
        }
        const next = {
          ...state,
          errorMonitor: {
            ...state.errorMonitor,
            issues: networkAdapter.getDetectedIssues(),
            injections: networkAdapter.getFaultInjections(),
          },
        };
        await chrome.storage.local.set({ [KEY]: next });
        return { ok: true, state: next };
      }
      if (typedMessage.type === "CREATE_NOTE") {
        const body = typedMessage.body.trim();
        if (!body && !typedMessage.screenshotDataUrl) {
          return {
            ok: false,
            error: "Add a note or capture a screenshot first",
          };
        }
        const note: InvestigationNote = {
          id: `note-${crypto.randomUUID()}`,
          timestamp: Date.now(),
          body,
          ...(typedMessage.screenshotDataUrl === undefined
            ? {}
            : { screenshotDataUrl: typedMessage.screenshotDataUrl }),
        };
        const next = {
          ...state,
          errorMonitor: {
            ...state.errorMonitor,
            notes: [...state.errorMonitor.notes, note].slice(-MAX_NOTES),
          },
        };
        await chrome.storage.local.set({ [KEY]: next });
        return { ok: true, state: next };
      }
      if (typedMessage.type === "DELETE_NOTE") {
        const next = {
          ...state,
          errorMonitor: {
            ...state.errorMonitor,
            notes: state.errorMonitor.notes.filter(
              (note) => note.id !== typedMessage.noteId,
            ),
          },
        };
        await chrome.storage.local.set({ [KEY]: next });
        return { ok: true, state: next };
      }
      if (typedMessage.type === "SET_ENABLED") {
        if (typedMessage.enabled && state.activeScenarioId === null) {
          return {
            ok: false,
            error: "Select a scenario before enabling chaos",
          };
        }
        const next = {
          ...state,
          enabled: typedMessage.enabled,
          activeScenarioId: typedMessage.enabled
            ? state.activeScenarioId
            : null,
        };
        await chrome.storage.local.set({ [KEY]: next });
        try {
          await syncNetwork(next);
        } catch (error) {
          if (typedMessage.enabled) {
            await chrome.storage.local.set({ [KEY]: state });
          }
          return {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Could not update FaultLab state",
          };
        }
        return { ok: true, state: next };
      }
      if (typedMessage.type === "ACTIVATE_SCENARIO") {
        const selected = await selectedTab();
        if (selected == null) return { ok: false, error: "Select an HTTP(S) tab first" };
        if (networkAdapter.attachedTabId !== null && networkAdapter.attachedTabId !== selected) {
          return { ok: false, error: "Stop the session on the other tab first" };
        }
        const scenario = state.scenarios.find(
          (candidate) => candidate.id === typedMessage.scenarioId,
        );
        if (!scenario) return { ok: false, error: "Unknown scenario" };
        const next = {
          ...state,
          enabled: true,
          activeScenarioId: scenario.id,
        };
        await chrome.storage.local.set({ [KEY]: next });
        try {
          await syncNetwork(next, selected, true);
        } catch (error) {
          await chrome.storage.local.set({ [KEY]: state });
          return {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Could not activate scenario",
          };
        }
        return { ok: true, state: next };
      }
      if (typedMessage.type === "DEACTIVATE_SCENARIO") {
        const next = { ...state, enabled: false, activeScenarioId: null };
        await chrome.storage.local.set({ [KEY]: next });
        try {
          await syncNetwork(next);
        } catch (error) {
          return {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Could not deactivate scenario",
          };
        }
        return { ok: true, state: next };
      }
      if (typedMessage.type === "UPDATE_SCENARIO") {
        const validationError = validateScenario(typedMessage.scenario);
        if (validationError) return { ok: false, error: validationError };
        const currentScenario = state.scenarios.find(
          (scenario) => scenario.id === typedMessage.scenario.id,
        );
        if (!currentScenario) {
          return { ok: false, error: "Unknown scenario" };
        }
        if (currentScenario.builtIn !== typedMessage.scenario.builtIn) {
          return { ok: false, error: "Scenario type cannot be changed" };
        }
        const next = {
          ...state,
          scenarios: state.scenarios.map((scenario) =>
            scenario.id === typedMessage.scenario.id
              ? typedMessage.scenario
              : scenario,
          ),
        };
        await chrome.storage.local.set({ [KEY]: next });
        if (state.activeScenarioId === typedMessage.scenario.id) {
          try {
            await syncNetwork(next);
          } catch (error) {
            await chrome.storage.local.set({ [KEY]: state });
            return {
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Could not update the active scenario",
            };
          }
        }
        return { ok: true, state: next };
      }
      if (typedMessage.type === "RESET_SCENARIO") {
        const defaultScenario = defaultScenarios.find(
          (scenario) => scenario.id === typedMessage.scenarioId,
        );
        if (!defaultScenario) return { ok: false, error: "Unknown scenario" };
        const next = {
          ...state,
          scenarios: state.scenarios.map((scenario) =>
            scenario.id === typedMessage.scenarioId
              ? defaultScenario
              : scenario,
          ),
        };
        await chrome.storage.local.set({ [KEY]: next });
        if (state.activeScenarioId === typedMessage.scenarioId) {
          try {
            await syncNetwork(next);
          } catch (error) {
            await chrome.storage.local.set({ [KEY]: state });
            return {
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Could not reset the active scenario",
            };
          }
        }
        return { ok: true, state: next };
      }
      if (typedMessage.type === "CREATE_SCENARIO") {
        const validationError = validateScenario(typedMessage.scenario);
        if (validationError) return { ok: false, error: validationError };
        if (typedMessage.scenario.builtIn) {
          return { ok: false, error: "Custom scenarios cannot be built-in" };
        }
        if (
          state.scenarios.some(
            (scenario) => scenario.id === typedMessage.scenario.id,
          )
        ) {
          return { ok: false, error: "Scenario ID already exists" };
        }
        const next = {
          ...state,
          scenarios: [...state.scenarios, typedMessage.scenario],
        };
        await chrome.storage.local.set({ [KEY]: next });
        return { ok: true, state: next };
      }
      if (typedMessage.type === "DELETE_SCENARIO") {
        const scenario = state.scenarios.find(
          (candidate) => candidate.id === typedMessage.scenarioId,
        );
        if (!scenario) return { ok: false, error: "Unknown scenario" };
        if (scenario.builtIn)
          return { ok: false, error: "Built-in scenarios cannot be deleted" };
        const next = {
          ...state,
          enabled:
            state.activeScenarioId === scenario.id ? false : state.enabled,
          activeScenarioId:
            state.activeScenarioId === scenario.id
              ? null
              : state.activeScenarioId,
          scenarios: state.scenarios.filter(
            (candidate) => candidate.id !== scenario.id,
          ),
        };
        await chrome.storage.local.set({ [KEY]: next });
        if (state.activeScenarioId === scenario.id) {
          try {
            await syncNetwork(next);
          } catch (error) {
            await chrome.storage.local.set({ [KEY]: state });
            return {
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Could not delete the active scenario",
            };
          }
        }
        return { ok: true, state: next };
      }
      if (typedMessage.type === "START_RECORDING") {
        const activeTabId = await selectedTab();
        if (activeTabId == null) {
          return { ok: false, error: "No active tab to record" };
        }
        if (networkAdapter.attachedTabId !== null && networkAdapter.attachedTabId !== activeTabId) {
          return { ok: false, error: "Stop the session on the other tab first" };
        }
        if (
          state.errorMonitor.active &&
          state.errorMonitor.tabId !== activeTabId
        ) {
          return { ok: false, error: "Stop monitoring on the other tab first" };
        }
        networkAdapter.clearRecordedRequests();
        const next = {
          ...state,
          recorder: {
            active: true,
            tabId: activeTabId,
            requests: [],
            events: [],
          },
        };
        await chrome.storage.local.set({ [KEY]: next });
        try {
          await syncNetwork(next, activeTabId);
        } catch (error) {
          await chrome.storage.local.set({ [KEY]: state });
          return {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Could not start recording",
          };
        }
        let activeTab: chrome.tabs.Tab;
        try {
          activeTab = await chrome.tabs.get(activeTabId);
        } catch (error) {
          await networkAdapter.stop();
          await chrome.storage.local.set({ [KEY]: state });
          return {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "The selected tab is no longer available",
          };
        }
        if (activeTab.url?.startsWith("http")) {
          networkAdapter.recordEvent(activeTabId, {
            id: `event-${crypto.randomUUID()}`,
            timestamp: Date.now(),
            type: "navigation",
            url: activeTab.url,
          });
          const recorded = {
            ...next,
            recorder: {
              ...next.recorder,
              requests: networkAdapter.getRecordedRequests(),
              events: networkAdapter.getRecordedEvents(),
            },
          };
          await chrome.storage.local.set({ [KEY]: recorded });
          return { ok: true, state: recorded };
        }
        return { ok: true, state: next };
      }
      if (typedMessage.type === "START_ERROR_MONITORING") {
        const activeTabId = await selectedTab();
        if (activeTabId == null) {
          return { ok: false, error: "No active tab to monitor" };
        }
        if (networkAdapter.attachedTabId !== null && networkAdapter.attachedTabId !== activeTabId) {
          return { ok: false, error: "Stop the session on the other tab first" };
        }
        if (state.recorder.active && state.recorder.tabId !== activeTabId) {
          return { ok: false, error: "Stop recording on the other tab first" };
        }
        if (
          state.errorMonitor.active &&
          state.errorMonitor.tabId !== activeTabId
        ) {
          return { ok: false, error: "Stop monitoring on the other tab first" };
        }
        networkAdapter.clearDetectedIssues();
        const next = {
          ...state,
          errorMonitor: {
            active: true,
            tabId: activeTabId,
            issues: [],
            injections: [],
            notes: state.errorMonitor.notes,
          },
        };
        await chrome.storage.local.set({ [KEY]: next });
        try {
          await syncNetwork(next, activeTabId);
        } catch (error) {
          await chrome.storage.local.set({ [KEY]: state });
          return {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Could not start error monitoring",
          };
        }
        return { ok: true, state: next };
      }
      if (typedMessage.type === "STOP_ERROR_MONITORING") {
        const next = {
          ...state,
          errorMonitor: {
            active: false,
            tabId: null,
            issues: networkAdapter.getDetectedIssues(),
            injections: networkAdapter.getFaultInjections(),
            notes: state.errorMonitor.notes,
          },
        };
        await chrome.storage.local.set({ [KEY]: next });
        await syncNetwork(next);
        return { ok: true, state: next };
      }
      if (typedMessage.type === "CLEAR_DETECTED_ISSUES") {
        networkAdapter.clearDetectedIssues();
        const next = {
          ...state,
          errorMonitor: { ...state.errorMonitor, issues: [], injections: [] },
        };
        await chrome.storage.local.set({ [KEY]: next });
        return { ok: true, state: next };
      }
      if (typedMessage.type === "STOP_RECORDING") {
        const next = {
          ...state,
          recorder: {
            active: false,
            tabId: null,
            requests: networkAdapter.getRecordedRequests(),
            events: networkAdapter.getRecordedEvents(),
          },
        };
        await chrome.storage.local.set({ [KEY]: next });
        await syncNetwork(next);
        return { ok: true, state: next };
      }
      if (typedMessage.type === "CLEAR_RECORDING") {
        networkAdapter.clearRecordedRequests();
        const next = {
          ...state,
          recorder: { ...state.recorder, requests: [], events: [] },
        };
        await chrome.storage.local.set({ [KEY]: next });
        return { ok: true, state: next };
      }
      if (typedMessage.type === "CREATE_SCENARIO_FROM_RECORDING") {
        const selected = state.recorder.requests.filter((request) =>
          typedMessage.requestIds.includes(request.id),
        );
        if (selected.length === 0) {
          return { ok: false, error: "Select at least one recorded request" };
        }
        const scenario = createScenarioFromRecordedRequests(
          typedMessage.name,
          selected,
          `custom-${crypto.randomUUID()}`,
        );
        const validationError = validateScenario(scenario);
        if (validationError) return { ok: false, error: validationError };
        if (!isScenarioPayload(scenario)) return { ok: false, error: `Generated scenario exceeds supported contract limits (maximum ${MAX_RULES} rules)` };
        const next = { ...state, scenarios: [...state.scenarios, scenario] };
        await chrome.storage.local.set({ [KEY]: next });
        return { ok: true, state: next };
      }
    });
    stateOperation = operation.then(
      () => undefined,
      () => undefined,
    );
    void operation.then(sendResponse).catch((e) =>
      sendResponse({
        ok: false,
        error: e instanceof Error ? e.message : "Unknown error",
      }),
    );
    return true;
  },
);
