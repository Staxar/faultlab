import { defaultScenarios, type RecordedRequest, type RecordedEvent as RuntimeRecordedEvent, type DetectedIssue, type FaultInjection, type InvestigationNote, type Scenario, type RuntimeState } from "@faultlab/core";
import { isRecord, isScenarioPayload, boundedString, MAX_ID_LENGTH, MAX_URL_LENGTH, MAX_MESSAGE_LENGTH, MAX_TARGET_LENGTH } from "../shared/scenario-contract";

const MAX_PERSISTED_ITEMS = 500;
const MAX_SCREENSHOT_CHARS = 800_000;

function isTabId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function normalizeScenario(value: unknown, defaultIds: Set<string>): Scenario | null {
  if (!isRecord(value)) return null;
  // Older scenario records can omit builtIn. Only built-in IDs are protected presets.
  const scenario = { id: value.id, name: value.name, description: value.description,
    builtIn: typeof value.id === "string" && defaultIds.has(value.id), rules: value.rules };
  return isScenarioPayload(scenario, { persisted: true }) ? scenario : null;
}

function normalizeRecordedRequest(value: unknown): RecordedRequest | null {
  if (
    !isRecord(value) ||
    !boundedString(value.id, MAX_ID_LENGTH) ||
    !boundedString(value.url, MAX_URL_LENGTH) ||
    !boundedString(value.method, 20)
  )
    return null;
  if (
    value.resourceType !== undefined &&
    !boundedString(value.resourceType, 20)
  )
    return null;
  if (
    value.graphqlOperationName !== undefined &&
    !boundedString(value.graphqlOperationName, 100)
  )
    return null;
  return {
    id: value.id,
    url: value.url,
    method: value.method,
    resourceType: value.resourceType,
    graphqlOperationName: value.graphqlOperationName,
    ...(typeof value.status === "number" && Number.isInteger(value.status) && value.status >= 100 && value.status <= 599 ? {status:value.status} : {}),
    ...(typeof value.durationMs === "number" && Number.isFinite(value.durationMs) && value.durationMs >= 0 ? {durationMs:value.durationMs} : {}),
  };
}

function normalizeRecordedEvent(value: unknown): RuntimeRecordedEvent | null {
  if (
    !isRecord(value) ||
    !boundedString(value.id, MAX_ID_LENGTH) ||
    typeof value.timestamp !== "number" ||
    !Number.isFinite(value.timestamp)
  )
    return null;
  if (value.type === "navigation" && boundedString(value.url, MAX_URL_LENGTH))
    return { id: value.id, timestamp: value.timestamp, type: "navigation", url: value.url };
  if (
    value.type === "interaction" &&
    (value.action === "click" || value.action === "change") &&
    boundedString(value.target, MAX_TARGET_LENGTH)
  )
    return { id: value.id, timestamp: value.timestamp, type: "interaction", action: value.action, target: value.target };
  return null;
}

function normalizeDetectedIssue(value: unknown): DetectedIssue | null {
  if (
    !isRecord(value) ||
    !boundedString(value.id, MAX_ID_LENGTH) ||
    typeof value.timestamp !== "number" ||
    !Number.isFinite(value.timestamp) ||
    !isTabId(value.tabId) ||
    !boundedString(value.message, MAX_MESSAGE_LENGTH)
  )
    return null;
  if (
    !["console", "network", "runtime", "unhandledrejection"].includes(
      typeof value.type === "string" ? value.type : "",
    )
  )
    return null;
  if (
    (value.source !== undefined && !boundedString(value.source, MAX_URL_LENGTH)) ||
    (value.url !== undefined && !boundedString(value.url, MAX_URL_LENGTH)) ||
    (value.status !== undefined && (typeof value.status !== "number" || !Number.isFinite(value.status))) ||
    (value.injectionId !== undefined &&
      !boundedString(value.injectionId, MAX_ID_LENGTH)) ||
    (value.scenarioId !== undefined && !boundedString(value.scenarioId, MAX_ID_LENGTH)) ||
    (value.ruleId !== undefined && !boundedString(value.ruleId, MAX_ID_LENGTH)) ||
    (value.requestId !== undefined && !boundedString(value.requestId, MAX_ID_LENGTH))
  )
    return null;
  return {
    id: value.id,
    timestamp: value.timestamp,
    tabId: value.tabId,
    type: value.type as DetectedIssue["type"],
    message: value.message,
    ...(typeof value.source === "string" ? { source: value.source } : {}),
    ...(typeof value.url === "string" ? { url: value.url } : {}),
    ...(typeof value.status === "number" ? { status: value.status } : {}),
    ...(typeof value.injectionId === "string"
      ? { injectionId: value.injectionId }
      : {}),
    ...(typeof value.scenarioId === "string"
      ? { scenarioId: value.scenarioId }
      : {}),
    ...(typeof value.ruleId === "string" ? { ruleId: value.ruleId } : {}),
    ...(typeof value.requestId === "string"
      ? { requestId: value.requestId }
      : {}),
  };
}

function normalizeFaultInjection(value: unknown): FaultInjection | null {
  if (
    !isRecord(value) ||
    !boundedString(value.id, MAX_ID_LENGTH) ||
    typeof value.timestamp !== "number" ||
    !Number.isFinite(value.timestamp) ||
    !isTabId(value.tabId) ||
    !boundedString(value.url, MAX_URL_LENGTH) ||
    !boundedString(value.method, 20) ||
    !boundedString(value.ruleId, MAX_ID_LENGTH) ||
    typeof value.action !== "string"
  )
    return null;
  if (value.requestId !== undefined && !boundedString(value.requestId, MAX_ID_LENGTH))
    return null;
  if (value.scenarioId !== undefined && !boundedString(value.scenarioId, MAX_ID_LENGTH))
    return null;
  if (value.status !== undefined && (typeof value.status !== "number" || !Number.isFinite(value.status)))
    return null;
  if (
    !["error", "delay", "timeout", "throttle", "mutate", "sequence", "offline"].includes(value.action)
  )
    return null;
  return {
    id: value.id, timestamp: value.timestamp, tabId: value.tabId, url: value.url,
    method: value.method, ruleId: value.ruleId, action: value.action as FaultInjection["action"],
    ...(typeof value.requestId === "string" ? { requestId: value.requestId } : {}),
    ...(typeof value.scenarioId === "string" ? { scenarioId: value.scenarioId } : {}),
    ...(typeof value.status === "number" ? { status: value.status } : {}),
  };
}

function normalizeInvestigationNote(value: unknown): InvestigationNote | null {
  if (
    !isRecord(value) ||
    !boundedString(value.id, MAX_ID_LENGTH) ||
    typeof value.timestamp !== "number" ||
    !Number.isFinite(value.timestamp) ||
    typeof value.body !== "string" ||
    value.body.length > 2000
  )
    return null;
  if (
    value.screenshotDataUrl !== undefined &&
    (typeof value.screenshotDataUrl !== "string" ||
      value.screenshotDataUrl.length > MAX_SCREENSHOT_CHARS ||
      !value.screenshotDataUrl.startsWith("data:image/"))
  )
    return null;
  return {
    id: value.id,
    timestamp: value.timestamp,
    body: value.body,
    ...(typeof value.screenshotDataUrl === "string"
      ? { screenshotDataUrl: value.screenshotDataUrl }
      : {}),
  };
}

export function normalizeRuntimeState(value: unknown): RuntimeState | null {
  if (!isRecord(value) || !Array.isArray(value.scenarios)) return null;
  const defaultIds = new Set(defaultScenarios.map((scenario) => scenario.id));
  const scenarios: Scenario[] = [];
  const scenarioIds = new Set<string>();
  for (const candidate of value.scenarios) {
    const scenario = normalizeScenario(candidate, defaultIds);
    if (scenario && !scenarioIds.has(scenario.id)) {
      scenarioIds.add(scenario.id);
      scenarios.push(scenario);
    }
  }
  for (const scenario of defaultScenarios) {
    if (!scenarioIds.has(scenario.id)) {
      scenarioIds.add(scenario.id);
      scenarios.push(scenario);
    }
  }
  const recorderValue = isRecord(value.recorder) ? value.recorder : {};
  const recorderTabId =
    isTabId(recorderValue.tabId) ? recorderValue.tabId : null;
  const recorderActive =
    recorderValue.active === true && recorderTabId !== null;
  const recorderRequests = Array.isArray(recorderValue.requests)
    ? recorderValue.requests
        .slice(-MAX_PERSISTED_ITEMS).map(normalizeRecordedRequest)
        .filter((request): request is RecordedRequest => request !== null)
    : [];
  const recorderEvents = Array.isArray(recorderValue.events)
    ? recorderValue.events
        .slice(-MAX_PERSISTED_ITEMS).map(normalizeRecordedEvent)
        .filter((event): event is RuntimeRecordedEvent => event !== null)
    : [];
  const monitorValue = isRecord(value.errorMonitor) ? value.errorMonitor : {};
  const monitorTabId =
    isTabId(monitorValue.tabId) ? monitorValue.tabId : null;
  const monitorActive =
    monitorValue.active === true && monitorTabId !== null;
  const issues = Array.isArray(monitorValue.issues)
    ? monitorValue.issues
        .slice(-MAX_PERSISTED_ITEMS).map(normalizeDetectedIssue)
        .filter((issue): issue is DetectedIssue => issue !== null)
    : [];
  const injections = Array.isArray(monitorValue.injections)
    ? monitorValue.injections
        .slice(-MAX_PERSISTED_ITEMS).map(normalizeFaultInjection)
        .filter((injection): injection is FaultInjection => injection !== null)
    : [];
  const notes = Array.isArray(monitorValue.notes)
    ? monitorValue.notes
        .slice(-20).map(normalizeInvestigationNote)
        .filter((note): note is InvestigationNote => note !== null)
    : [];
  const activeScenarioId =
    typeof value.activeScenarioId === "string" &&
    scenarioIds.has(value.activeScenarioId) &&
    value.enabled === true
      ? value.activeScenarioId
      : null;
  return {
    enabled: value.enabled === true && activeScenarioId !== null,
    activeScenarioId,
    scenarios,
    recorder: {
      active: recorderActive,
      tabId: recorderActive ? recorderTabId : null,
      requests: recorderRequests.slice(-MAX_PERSISTED_ITEMS),
      events: recorderEvents.slice(-MAX_PERSISTED_ITEMS),
    },
    errorMonitor: {
      active: monitorActive,
      tabId: monitorActive ? monitorTabId : null,
      issues: issues.slice(-MAX_PERSISTED_ITEMS),
      injections: injections.slice(-MAX_PERSISTED_ITEMS),
      notes: notes.slice(-20),
    },
  };
}

