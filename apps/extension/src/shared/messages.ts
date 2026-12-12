import type { RuntimeMessage } from "@faultlab/core";
import { isScenarioPayload, isRecord, onlyKeys, MAX_ID_LENGTH, MAX_URL_LENGTH, MAX_MESSAGE_LENGTH, MAX_TARGET_LENGTH } from "./scenario-contract";
export { isScenarioPayload } from "./scenario-contract";
export const FAULTLAB_CHANNEL = "faultlab";

const MESSAGE_KEYS: Record<RuntimeMessage["type"], readonly string[]> = {
  GET_STATE: [], GET_RULE_FEEDBACK: [], GET_DISCOVERED_DATA: [], SET_ENABLED: ["enabled"],
  GET_SAMPLE_STATUS: [], SET_SAMPLE_CAPTURE: ["enabled"], GET_RESPONSE_SAMPLE: ["requestId"], CLEAR_RESPONSE_SAMPLES: [],
  ACTIVATE_SCENARIO: ["scenarioId"], DEACTIVATE_SCENARIO: [],
  UPDATE_SCENARIO: ["scenario"], RESET_SCENARIO: ["scenarioId"], CREATE_SCENARIO: ["scenario"],
  DELETE_SCENARIO: ["scenarioId"], START_RECORDING: [], STOP_RECORDING: [], CLEAR_RECORDING: [],
  CREATE_SCENARIO_FROM_RECORDING: ["name", "requestIds"], RECORD_EVENT: ["event"], REPORT_ISSUE: ["issue"],
  START_ERROR_MONITORING: [], STOP_ERROR_MONITORING: [], CLEAR_DETECTED_ISSUES: [],
  CREATE_NOTE: ["body", "screenshotDataUrl"], DELETE_NOTE: ["noteId"], CAPTURE_SCREENSHOT: [],
};

export function isRuntimeMessage(message: unknown): message is RuntimeMessage {
  if (!isRecord(message) || typeof message.type !== "string" || !Object.hasOwn(MESSAGE_KEYS, message.type) || !onlyKeys(message, ["type", ...MESSAGE_KEYS[message.type as RuntimeMessage['type']]])) {
    return false;
  }

  const candidate = message as {
    type?: unknown;
    enabled?: unknown;
    scenarioId?: unknown;
    scenario?: unknown;
  };
  if (
    candidate.type === "GET_STATE" ||
    candidate.type === "GET_RULE_FEEDBACK" ||
    candidate.type === "GET_DISCOVERED_DATA" ||
    candidate.type === "DEACTIVATE_SCENARIO"
  ) {
    return true;
  }
  if (candidate.type === "GET_SAMPLE_STATUS" || candidate.type === "CLEAR_RESPONSE_SAMPLES") return true;
  if (candidate.type === "GET_RESPONSE_SAMPLE") return typeof message.requestId === "string" && message.requestId.length > 0 && message.requestId.length <= MAX_ID_LENGTH;
  if (candidate.type === "SET_ENABLED" || candidate.type === "SET_SAMPLE_CAPTURE") {
    return typeof candidate.enabled === "boolean";
  }
  if (candidate.type === "UPDATE_SCENARIO") {
    return isScenarioPayload(candidate.scenario);
  }
  if (candidate.type === "RESET_SCENARIO") {
    return (
      typeof candidate.scenarioId === "string" &&
      candidate.scenarioId.length <= MAX_ID_LENGTH
    );
  }
  if (candidate.type === "DELETE_SCENARIO") {
    return (
      typeof candidate.scenarioId === "string" &&
      candidate.scenarioId.length <= MAX_ID_LENGTH
    );
  }
  if (candidate.type === "CREATE_SCENARIO") {
    return isScenarioPayload(candidate.scenario);
  }
  if (
    candidate.type === "START_RECORDING" ||
    candidate.type === "STOP_RECORDING" ||
    candidate.type === "CLEAR_RECORDING"
  ) {
    return true;
  }
  if (candidate.type === "CAPTURE_SCREENSHOT") {
    return true;
  }
  if (candidate.type === "CREATE_NOTE") {
    const noteCandidate = candidate as {
      body?: unknown;
      screenshotDataUrl?: unknown;
    };
    return (
      typeof noteCandidate.body === "string" &&
      noteCandidate.body.length <= MAX_MESSAGE_LENGTH &&
      (noteCandidate.screenshotDataUrl === undefined ||
        (typeof noteCandidate.screenshotDataUrl === "string" &&
          noteCandidate.screenshotDataUrl.startsWith("data:image/") &&
          noteCandidate.screenshotDataUrl.length <= 800_000))
    );
  }
  if (candidate.type === "DELETE_NOTE") {
    const noteCandidate = candidate as { noteId?: unknown };
    return (
      typeof noteCandidate.noteId === "string" &&
      noteCandidate.noteId.length <= MAX_ID_LENGTH
    );
  }
  if (candidate.type === "CREATE_SCENARIO_FROM_RECORDING") {
    const recordingCandidate = candidate as {
      name?: unknown;
      requestIds?: unknown;
    };
    return (
      typeof recordingCandidate.name === "string" &&
      recordingCandidate.name.length <= 50 &&
      Array.isArray(recordingCandidate.requestIds) &&
      recordingCandidate.requestIds.length <= 500 &&
      recordingCandidate.requestIds.every(
        (id) => typeof id === "string" && id.length <= MAX_ID_LENGTH,
      )
    );
  }
  if (candidate.type === "RECORD_EVENT") {
    const eventCandidate = candidate as { event?: Record<string, unknown> };
    const event = eventCandidate.event;
    if (
      !isRecord(event) ||
      !onlyKeys(event, event.type === "navigation" ? ["id", "timestamp", "type", "url"] : ["id", "timestamp", "type", "action", "target"]) ||
      typeof event.id !== "string" ||
      event.id.length > MAX_ID_LENGTH ||
      typeof event.timestamp !== "number" ||
      !Number.isFinite(event.timestamp)
    ) {
      return false;
    }
    if (event.type === "navigation") {
      return (
        typeof event.url === "string" && event.url.length <= MAX_URL_LENGTH
      );
    }
    return (
      event.type === "interaction" &&
      (event.action === "click" || event.action === "change") &&
      typeof event.target === "string" &&
      event.target.length <= MAX_TARGET_LENGTH
    );
  }
  if (candidate.type === "REPORT_ISSUE") {
    const issueCandidate = candidate as { issue?: Record<string, unknown> };
    const issue = issueCandidate.issue;
    if (
      !isRecord(issue) ||
      !onlyKeys(issue, ["id", "timestamp", "type", "message", "source", "url", "status"]) ||
      typeof issue.id !== "string" ||
      issue.id.length > MAX_ID_LENGTH ||
      typeof issue.timestamp !== "number" ||
      !Number.isFinite(issue.timestamp) ||
      typeof issue.message !== "string" ||
      issue.message.length > MAX_MESSAGE_LENGTH
    ) {
      return false;
    }
    if (
      (issue.source !== undefined &&
        (typeof issue.source !== "string" ||
          issue.source.length > MAX_URL_LENGTH)) ||
      (issue.url !== undefined &&
        (typeof issue.url !== "string" || issue.url.length > MAX_URL_LENGTH)) ||
      (issue.status !== undefined &&
        (typeof issue.status !== "number" || !Number.isFinite(issue.status)))
    ) {
      return false;
    }
    return issue.type === "runtime" || issue.type === "unhandledrejection";
  }
  if (
    candidate.type === "START_ERROR_MONITORING" ||
    candidate.type === "STOP_ERROR_MONITORING" ||
    candidate.type === "CLEAR_DETECTED_ISSUES"
  ) {
    return true;
  }
  return (
    candidate.type === "ACTIVATE_SCENARIO" &&
    typeof candidate.scenarioId === "string" &&
    candidate.scenarioId.length <= MAX_ID_LENGTH
  );
}
