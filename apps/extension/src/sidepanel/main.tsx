import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  createScenarioFromRecordedRequests,
  formatObservatoryMarkdown,
  groupDetectedIssues,
  isResponseAction,
  MAX_SEQUENCE_BODIES,
  normalizeHttpEndpoint,
  parseOverrideJson,
  previewJsonMutations,
  validateScenario,
  redactReportText,
} from "@faultlab/core";
import type {
  JsonMutation,
  RequestMatcher,
  RuleAction,
  DetectedIssue,
  RecordedEvent,
  RecordedRequest,
  RuntimeMessage,
  RuntimeState,
  ResponseSample,
  Scenario,
} from "@faultlab/core";
import { isScenarioPayload } from "../shared/scenario-contract";
import { scenarioRecipes } from "./scenario-recipes";
import { ResponseSamplesPanel } from "./response-samples-panel";
import "./styles.css";

const devChromeReady = import.meta.env.DEV
  ? import("./dev-chrome").then(({ installDevChrome }) => installDevChrome())
  : Promise.resolve();

const empty: RuntimeState = {
  enabled: false,
  activeScenarioId: null,
  scenarios: [],
  recorder: { active: false, tabId: null, requests: [], events: [] },
  errorMonitor: {
    active: false,
    tabId: null,
    issues: [],
    injections: [],
    notes: [],
  },
};
type RuntimeResponse = {
  ok: boolean;
  state?: RuntimeState;
  discovered?: {
    urls: string[];
    graphqlOperations: string[];
    jsonPaths: string[];
  };
  screenshotDataUrl?: string;
  sample?: ResponseSample;
  sampleCaptureEnabled?: boolean;
  error?: string;
};
const SCENARIO_FILE_FORMAT = "faultlab-scenario";
const SCENARIO_FILE_VERSION = 1;
const SCENARIO_FILE_ENDPOINT_VERSION = 2;
const SCENARIO_FILE_SEQUENCE_VERSION = 3;
const MAX_SCENARIO_FILE_BYTES = 512 * 1024;
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const RESOURCE_TYPES = ["fetch", "xhr", "document", "script", "image"];
const STATUS_CODES = [401, 403, 404, 408, 429, 500, 502, 503, 504] as const;
const MUTATION_TYPES: JsonMutation["op"][] = [
  "set",
  "remove",
  "nullify",
  "empty_array",
  "type_mismatch",
];
const TARGET_TYPES = ["string", "number", "boolean", "null"] as const;
const ACTION_TYPES: RuleAction["type"][] = [
  "error",
  "delay",
  "timeout",
  "throttle",
  "offline",
  "mutate",
  "sequence",
];
const VIEWS = ["Scenarios", "Data Overrides", "Network Recorder", "Error Observatory"] as const;
type View = (typeof VIEWS)[number];

type FindingFilter = "all" | DetectedIssue["type"] | "correlated";

function createAction(type: RuleAction["type"]): RuleAction {
  if (type === "error") return { type, status: 500, probability: 1 };
  if (type === "delay") return { type, delayMs: 800, probability: 1 };
  if (type === "timeout") return { type, timeoutMs: 5000, probability: 1 };
  if (type === "throttle") {
    return {
      type,
      latencyMs: 0,
      downloadKbps: 500,
      uploadKbps: 500,
      probability: 1,
    };
  }
  if (type === "sequence") return { type, bodies: ["{}", "{}"], probability: 1 };
  if (type === "mutate") {
    return {
      type,
      mutations: [{ op: "remove", path: "/field" }],
      probability: 1,
    };
  }
  return { type, probability: 1 };
}

function createCustomScenario(): Scenario {
  return {
    id: `custom-${crypto.randomUUID()}`,
    name: "New scenario",
    description: "A local custom failure scenario.",
    builtIn: false,
    rules: [
      {
        id: `rule-${crypto.randomUUID()}`,
        name: "Failure rule",
        enabled: true,
        matcher: { resourceTypes: ["fetch", "xhr"] },
        action: createAction("delay"),
      },
    ],
  };
}

function createCustomRule(number: number) {
  return {
    id: `rule-${crypto.randomUUID()}`,
    name: `Failure rule ${number}`,
    enabled: true,
    matcher: { resourceTypes: ["fetch", "xhr"] },
    action: createAction("delay"),
  };
}

function hasBroadMatcher(scenario: Scenario): boolean {
  return scenario.rules.some((rule) => {
    if (!rule.enabled) return false;
    const matcher = rule.matcher;
    return !(
      matcher.urlIncludes ||
      matcher.urlEndpoint ||
      matcher.methods?.length ||
      matcher.resourceTypes?.length ||
      matcher.graphqlOperationName
    );
  });
}

function describeRecordedEvent(event: RecordedEvent): string {
  if (event.type === "navigation") return `Navigated to ${event.url}`;
  return `${event.action === "click" ? "Clicked" : "Changed"} ${event.target}`;
}

function issueLabel(issue: DetectedIssue): string {
  if (issue.type === "unhandledrejection") return "Promise rejection";
  if (issue.type === "runtime") return "Runtime error";
  if (issue.type === "console") return "Console error";
  return "Network failure";
}

function issueTypeLabel(type: DetectedIssue["type"]): string {
  return issueLabel({ type } as DetectedIssue);
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"]/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[
        character
      ] ?? character,
  );
}

const send = (message: RuntimeMessage): Promise<RuntimeResponse> =>
  chrome.runtime.sendMessage(message);
function SequenceEditor({ bodies, onChange }: {
  bodies: string[];
  onChange: (bodies: string[]) => void;
}) {
  const move = (from: number, to: number) => {
    const reordered = [...bodies];
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    onChange(reordered);
  };

  return (
    <div className="mutation-list">
      <span>Response sequence</span>
      <p className="field-hint">
        Matching JSON responses use these bodies in order, preserving HTTP status.
        After the last body, requests get the original response. Reactivating starts from response 1.
      </p>
      {bodies.map((body, index) => (
        <div className="sequence-step" key={index}>
          <label>
            Response {index + 1} JSON
            <textarea
              rows={3}
              maxLength={16384}
              spellCheck={false}
              value={body}
              onChange={(event) => onChange(bodies.map((value, position) =>
                position === index ? event.target.value : value,
              ))}
            />
          </label>
          <div className="sequence-actions">
            <button type="button" className="secondary" disabled={index === 0}
              aria-label={`Move response ${index + 1} up`}
              onClick={() => move(index, index - 1)}>Move up</button>
            <button type="button" className="secondary" disabled={index === bodies.length - 1}
              aria-label={`Move response ${index + 1} down`}
              onClick={() => move(index, index + 1)}>Move down</button>
            <button type="button" className="secondary" disabled={bodies.length <= 2}
              aria-label={`Remove response ${index + 1}`}
              onClick={() => onChange(bodies.filter((_, position) => position !== index))}>Remove</button>
          </div>
        </div>
      ))}
      <button type="button" className="secondary" disabled={bodies.length >= MAX_SEQUENCE_BODIES}
        onClick={() => onChange([...bodies, "{}"])}>Add response</button>
    </div>
  );
}

function MutationPreview({ mutations }: { mutations: JsonMutation[] }) {
  const [sample, setSample] = useState("");
  const [result, setResult] = useState<ReturnType<typeof previewJsonMutations> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => setResult(null), [mutations, sample]);

  return (
    <details className="mutation-preview">
      <summary>Preview before and after</summary>
      <label>
        Sample response (before)
        <textarea
          value={sample}
          rows={4}
          maxLength={16384}
          spellCheck={false}
          onChange={(event) => setSample(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="secondary"
        onClick={() => {
          try {
            parseOverrideJson(sample);
            for (const mutation of mutations) {
              if (mutation.op === "set") parseOverrideJson(mutation.json);
            }
            setError("");
            setResult(previewJsonMutations(sample, mutations));
          } catch {
            setResult(null);
            setError("Enter valid JSON within the size and depth limits for the sample and replacements.");
          }
        }}
      >
        Run preview
      </button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <p aria-live="polite">
            {result.matches.map((count, index) =>
              `Operation ${index + 1}: ${count === 0 ? "no matches" : `${count} matched`}`,
            ).join(" · ")}
          </p>
          <label>
            Result (after)
            <textarea readOnly value={result.body} rows={4} />
          </label>
        </>
      )}
    </details>
  );
}

function downloadFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function EditorDialog({ children, onCancel }: {
  children: React.ReactNode;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="editor-dialog"
      aria-labelledby="editor-title"
      onCancel={(event) => {
        event.preventDefault();
        ref.current?.close();
        onCancel();
      }}
    >
      {children}
    </dialog>
  );
}

function App() {
  const [state, setState] = useState(empty);
  const [view, setView] = useState<View>("Scenarios");
  const scenarioFile = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Scenario | null>(null);
  const [selectedRecordings, setSelectedRecordings] = useState<Set<string>>(
    new Set(),
  );
  const [noteBody, setNoteBody] = useState("");
  const [pendingScreenshot, setPendingScreenshot] = useState<string | null>(
    null,
  );
  const [findingFilter, setFindingFilter] = useState<FindingFilter>("all");
  const [discoveredData, setDiscoveredData] = useState<
    RuntimeResponse["discovered"]
  >({
    urls: [],
    graphqlOperations: [],
    jsonPaths: [],
  });
  const findings = groupDetectedIssues(state.errorMonitor.issues);
  const visibleFindings = findings.filter((finding) => {
    if (findingFilter === "all") return true;
    if (findingFilter === "correlated") return finding.injectionId !== undefined;
    return finding.type === findingFilter;
  });
  useEffect(() => {
    let mounted = true;
    void devChromeReady
      .then(() => send({ type: "GET_STATE" }))
      .then((response) => {
        if (!mounted) return;
        if (response.state) setState(response.state);
        if (!response.ok)
          setError(response.error ?? "Could not load FaultLab state");
      })
      .catch((reason: unknown) => {
        if (mounted)
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not load FaultLab state",
          );
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    // Another extension page can start a session while this panel is idle.
    // Refresh on navigation and keep the Recorder current even before activation.
    if (loading) return;
    const active = state.enabled || state.recorder.active || state.errorMonitor.active;
    let mounted = true;
    let reading = false;
    const readState = () => {
      if (reading) return;
      reading = true;
      void send({ type: "GET_STATE" })
        .then((response) => {
          if (!mounted) return;
          if (response.state) setState(response.state);
          if (!response.ok) setError(response.error ?? "Could not refresh session state");
        })
        .catch((reason: unknown) => {
          if (mounted) setError(reason instanceof Error ? reason.message : "Could not refresh session state");
        })
        .finally(() => { reading = false; });
    };
    readState();
    const interval = window.setInterval(readState, active ? 1000 : 2000);
    return () => { mounted = false; window.clearInterval(interval); };
  }, [loading, view, state.enabled, state.recorder.active, state.errorMonitor.active]);
  useEffect(() => {
    if (!draft) return;
    let mounted = true;
    const readOperations = async () => {
      try {
        const response = await send({ type: "GET_DISCOVERED_DATA" });
        if (mounted && response.discovered) {
          setDiscoveredData(response.discovered);
        }
      } catch {
        // Operation discovery is optional and should not block scenario editing.
      }
    };
    void readOperations();
    const interval = window.setInterval(() => void readOperations(), 750);
    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, [Boolean(draft)]);
  const refresh = async (message: RuntimeMessage): Promise<boolean> => {
    setError(null);
    try {
      const response = await send(message);
      if (response.state) setState(response.state);
      if (!response.ok)
        setError(response.error ?? "FaultLab could not apply the change");
      return response.ok;
    } catch (reason: unknown) {
      setError(
        reason instanceof Error
          ? reason.message
          : "FaultLab could not apply the change",
      );
      return false;
    }
  };
  const toggleRecordingSelection = (requestId: string) =>
    setSelectedRecordings((current) => {
      const next = new Set(current);
      if (next.has(requestId)) next.delete(requestId);
      else next.add(requestId);
      return next;
    });
  const startRecording = async () => {
    setSelectedRecordings(new Set());
    await refresh({ type: "START_RECORDING" });
  };
  const stopRecording = async () => {
    await refresh({ type: "STOP_RECORDING" });
  };
  const clearRecording = async () => {
    setSelectedRecordings(new Set());
    await refresh({ type: "CLEAR_RECORDING" });
  };
  const startErrorMonitoring = async () => {
    await refresh({ type: "START_ERROR_MONITORING" });
  };
  const stopErrorMonitoring = async () => {
    await refresh({ type: "STOP_ERROR_MONITORING" });
  };
  const clearDetectedIssues = async () => {
    await refresh({ type: "CLEAR_DETECTED_ISSUES" });
  };
  const captureScreenshot = async () => {
    setError(null);
    try {
      const response = await send({ type: "CAPTURE_SCREENSHOT" });
      if (response.screenshotDataUrl) {
        setPendingScreenshot(response.screenshotDataUrl);
      } else if (!response.ok) {
        setError(response.error ?? "Could not capture screenshot");
      }
    } catch (reason: unknown) {
      setError(
        reason instanceof Error ? reason.message : "Could not capture screenshot",
      );
    }
  };
  const createNote = async () => {
    if (!noteBody.trim() && !pendingScreenshot) {
      setError("Add a note or capture a screenshot first");
      return;
    }
    if (
      await refresh({
        type: "CREATE_NOTE",
        body: noteBody,
        ...(pendingScreenshot ? { screenshotDataUrl: pendingScreenshot } : {}),
      })
    ) {
      setNoteBody("");
      setPendingScreenshot(null);
    }
  };
  const deleteNote = async (noteId: string) => {
    await refresh({ type: "DELETE_NOTE", noteId });
  };
  const exportMarkdown = () => {
    const markdown = formatObservatoryMarkdown({
      issues: state.errorMonitor.issues,
      injections: state.errorMonitor.injections,
      notes: state.errorMonitor.notes,
    });
    downloadFile(
      new Blob([markdown], { type: "text/markdown" }),
      `faultlab-observatory-${new Date().toISOString().slice(0, 10)}.md`,
    );
  };
  const exportPdf = () => {
    const reportWindow = window.open("", "_blank", "width=900,height=700");
    if (!reportWindow) {
      setError("Allow pop-ups to print the report as PDF");
      return;
    }
    const findingsHtml = findings.length
      ? findings
          .map(
            (finding) => `<article><h2>${escapeHtml(issueTypeLabel(finding.type))} <small>${finding.count}x</small></h2><p>${escapeHtml(redactReportText(finding.message))}</p><p class="meta">${escapeHtml([finding.scenarioId, finding.ruleId, finding.url].filter((part): part is string => Boolean(part)).map(redactReportText).join(" · "))}</p></article>`,
          )
          .join("")
      : "<p>No findings recorded.</p>";
    const notesHtml = state.errorMonitor.notes.length
      ? state.errorMonitor.notes
          .map(
            (note) => `<article><h2>Note <small>${new Date(note.timestamp).toLocaleString()}</small></h2><p>${escapeHtml(redactReportText(note.body))}</p>${note.screenshotDataUrl ? `<img src="${escapeHtml(note.screenshotDataUrl)}" alt="Evidence screenshot">` : ""}</article>`,
          )
          .join("")
      : "<p>No notes recorded.</p>";
    reportWindow.document.write(`<!doctype html><html><head><title>FaultLab Error Observatory</title><style>body{font:14px -apple-system,BlinkMacSystemFont,sans-serif;color:#20232a;max-width:850px;margin:40px auto;padding:0 24px}h1{color:#9b3c22;border-bottom:2px solid #9b3c22;padding-bottom:10px}h2{font-size:16px;margin-bottom:8px}article{border-left:3px solid #d65b32;padding:10px 14px;margin:14px 0;break-inside:avoid}small,.meta{color:#68707d;font-weight:normal}img{display:block;max-width:100%;max-height:520px;margin-top:12px} @media print{body{margin:20px auto}}</style></head><body><h1>FaultLab Error Observatory</h1><p>Generated ${escapeHtml(new Date().toLocaleString())}</p><h2>Findings</h2>${findingsHtml}<h2>Notes and evidence</h2>${notesHtml}</body></html>`);
    reportWindow.addEventListener("load", () => {
      reportWindow.focus();
      reportWindow.print();
    }, { once: true });
    reportWindow.document.close();
  };
  const createFromRecording = async () => {
    const requestIds = [...selectedRecordings];
    if (requestIds.length === 0) {
      setError("Select at least one recorded request");
      return;
    }
    const name = window.prompt("Scenario name", "Recorded scenario");
    if (name == null) return;
    if (
      await refresh({
        type: "CREATE_SCENARIO_FROM_RECORDING",
        name,
        requestIds,
      })
    ) {
      setSelectedRecordings(new Set());
    }
  };
  const selectedApiRequests = state.recorder.requests.filter(
    (request) => selectedRecordings.has(request.id) &&
      ["fetch", "xhr"].includes(request.resourceType ?? "") &&
      normalizeHttpEndpoint(request.url),
  );
  const openOverrideFromRecording = () => {
    const scenario = createScenarioFromRecordedRequests(
      "Recorded data override",
      selectedApiRequests,
      `custom-${crypto.randomUUID()}`,
    );
    setError(null);
    setDraft({
      ...scenario,
      rules: scenario.rules.map((rule) => ({
        ...rule,
        matcher: {
          ...rule.matcher,
          urlEndpoint: rule.matcher.urlIncludes,
          urlIncludes: undefined,
        },
        action: {
          type: "mutate",
          probability: 1,
          mutations: [{ op: "set", path: "", json: "" }],
        },
      })),
    });
  };
  const updateDraft = (update: (scenario: Scenario) => Scenario) => {
    setError(null);
    setDraft((current) => (current ? update(current) : current));
  };
  const updateMatcher = (
    ruleIndex: number,
    update: (matcher: RequestMatcher) => RequestMatcher,
  ) =>
    updateDraft((scenario) => ({
      ...scenario,
      rules: scenario.rules.map((rule, index) =>
        index === ruleIndex ? { ...rule, matcher: update(rule.matcher) } : rule,
      ),
    }));
  const updateAction = (
    ruleIndex: number,
    update: (action: RuleAction) => RuleAction,
  ) =>
    updateDraft((scenario) => ({
      ...scenario,
      rules: scenario.rules.map((rule, index) =>
        index === ruleIndex ? { ...rule, action: update(rule.action) } : rule,
      ),
    }));
  const toggleMatcherValue = (
    ruleIndex: number,
    field: "methods" | "resourceTypes",
    value: string,
  ) =>
    updateMatcher(ruleIndex, (matcher) => {
      const values = matcher[field] ?? [];
      return {
        ...matcher,
        [field]: values.includes(value)
          ? values.filter((item) => item !== value)
          : [...values, value],
      };
    });
  const openEditor = (scenario: Scenario) => {
    setError(null);
    setDraft(structuredClone(scenario));
  };
  const openNewEditor = () => {
    setError(null);
    const scenario = createCustomScenario();
    if (view === "Data Overrides") {
      scenario.name = "New data override";
      scenario.description = "";
      scenario.rules[0].name = "Response override";
      scenario.rules[0].action = {
        type: "mutate",
        probability: 1,
        mutations: [{ op: "set", path: "", json: "" }],
      };
    }
    setDraft(scenario);
  };
  const importScenario = async (file: File) => {
    setError(null);
    try {
      if (file.size > MAX_SCENARIO_FILE_BYTES) {
        throw new Error("Scenario files must be at most 512 KB");
      }
      const payload = JSON.parse(await file.text()) as {
        format?: unknown;
        version?: unknown;
        scenario?: unknown;
      } | null;
      if (
        payload?.format !== SCENARIO_FILE_FORMAT ||
        (payload.version !== SCENARIO_FILE_VERSION &&
          payload.version !== SCENARIO_FILE_ENDPOINT_VERSION &&
          payload.version !== SCENARIO_FILE_SEQUENCE_VERSION)
      ) {
        throw new Error("Choose a supported FaultLab scenario file");
      }
      if (!isScenarioPayload(payload.scenario)) {
        throw new Error("The scenario file contains invalid settings");
      }
      const { name, description, rules } = payload.scenario;
      setDraft((current) => current ?? {
        id: `custom-${crypto.randomUUID()}`,
        name,
        description,
        rules,
        builtIn: false,
      });
    } catch (error) {
      setError(error instanceof SyntaxError
        ? "The scenario file must contain valid JSON"
        : error instanceof Error ? error.message : "Could not read the scenario file");
    }
  };
  const exportScenario = () => {
    if (!draft) return;
    const draftError = validateScenario(draft);
    if (draftError) {
      setError(draftError);
      return;
    }
    let version = SCENARIO_FILE_VERSION;
    if (draft.rules.some(({ matcher }) => matcher.urlEndpoint !== undefined)) {
      version = SCENARIO_FILE_ENDPOINT_VERSION;
    }
    if (draft.rules.some(({ action }) => action.type === "sequence")) {
      version = SCENARIO_FILE_SEQUENCE_VERSION;
    }
    const blob = new Blob([JSON.stringify({
      format: SCENARIO_FILE_FORMAT,
      version,
      scenario: draft,
    }, null, 2)], { type: "application/json" });
    if (blob.size > MAX_SCENARIO_FILE_BYTES) {
      setError("Scenario files must be at most 512 KB");
      return;
    }
    if (!window.confirm("The JSON file includes request matchers and replacement values. Review it before sharing. Download this scenario?")) {
      return;
    }
    downloadFile(blob, "faultlab-scenario.json");
  };
  const saveDraft = async () => {
    if (!draft) return;
    const draftError = validateScenario(draft);
    if (draftError) {
      setError(draftError);
      return;
    }
    const exists = state.scenarios.some((scenario) => scenario.id === draft.id);
    const message: RuntimeMessage = exists
      ? { type: "UPDATE_SCENARIO", scenario: draft }
      : { type: "CREATE_SCENARIO", scenario: draft };
    if (await refresh(message)) {
      const hasOverrides = draft.rules.some(({ action }) => isResponseAction(action));
      setView(hasOverrides ? "Data Overrides" : "Scenarios");
      setDraft(null);
    }
  };
  const resetDraft = async () => {
    if (!draft) return;
    if (await refresh({ type: "RESET_SCENARIO", scenarioId: draft.id })) {
      setDraft(null);
    }
  };
  const activate = (s: Scenario) => {
    if (state.activeScenarioId === s.id) {
      void refresh({ type: "DEACTIVATE_SCENARIO" });
      return;
    }
    if (
      hasBroadMatcher(s) &&
      !window.confirm(
        `${s.name} contains a rule that matches all requests. Activate it?`,
      )
    ) {
      return;
    }
    void refresh({ type: "ACTIVATE_SCENARIO", scenarioId: s.id });
  };
  const deleteScenario = async (scenario: Scenario) => {
    if (!window.confirm(`Delete ${scenario.name}?`)) return;
    await refresh({ type: "DELETE_SCENARIO", scenarioId: scenario.id });
  };
  const addRule = () =>
    updateDraft((scenario) =>
      scenario.builtIn
        ? scenario
        : {
            ...scenario,
            rules: [
              ...scenario.rules,
              createCustomRule(scenario.rules.length + 1),
            ],
          },
    );
  const removeRule = (ruleIndex: number) =>
    updateDraft((scenario) =>
      scenario.builtIn || scenario.rules.length === 1
        ? scenario
        : {
            ...scenario,
            rules: scenario.rules.filter((_, index) => index !== ruleIndex),
          },
    );
  const operationOptions = discoveredData?.graphqlOperations ?? [];
  const urlOptions = discoveredData?.urls ?? [];
  const jsonPathOptions = discoveredData?.jsonPaths.filter(Boolean) ?? [];
  const activeScenario = state.scenarios.find(({ id }) => id === state.activeScenarioId);
  const showingOverrides = view === "Data Overrides";
  const scenarioView = view === "Scenarios" || showingOverrides;
  const visibleScenarios = state.scenarios.filter(({ rules }) =>
    rules.some(({ action }) => isResponseAction(action)) === showingOverrides,
  );
  const visibleRecipes = scenarioRecipes.filter(({ rules }) =>
    rules.some(({ action }) => isResponseAction(action)) === showingOverrides,
  );
  return (
    <main className="app">
      {import.meta.env.DEV && (
        <div className="dev-banner">Local development mode · Chrome APIs mocked</div>
      )}
      <header className="app-header">
        <h1>FaultLab</h1>
        <button
          className={state.enabled ? "power on" : "power"}
          type="button"
          aria-label="Enable interception"
          aria-pressed={state.enabled}
          disabled={loading}
          onClick={() =>
            void refresh({ type: "SET_ENABLED", enabled: !state.enabled })
          }
        >
          {state.enabled ? "On" : "Off"}
        </button>
      </header>
      <div className="status">
        <div role="status" className="status-message">
          <i className={state.enabled ? "dot active" : "dot"} aria-hidden="true" />
          <span>
            {loading
              ? "Loading FaultLab state"
              : !state.enabled
                ? "Fault injection disabled"
                : activeScenario
                  ? `Active · ${activeScenario.name}`
                  : "Fault injection enabled"}
          </span>
        </div>
        {state.enabled && activeScenario && (
          <button
            className="secondary"
            type="button"
            onClick={() => void refresh({ type: "DEACTIVATE_SCENARIO" })}
          >
            Stop scenario
          </button>
        )}
      </div>
      <nav className="views" aria-label="FaultLab tools">
        {VIEWS.map((item) => (
          <button
            key={item}
            type="button"
            aria-current={view === item ? "page" : undefined}
            onClick={() => setView(item)}
          >
            {item}
          </button>
        ))}
      </nav>
      {error && !draft && <div className="error" role="alert">{error}</div>}
      <section className="recorder-panel" hidden={view !== "Network Recorder"}>
        <div className="section-heading">
          <h2>Network Recorder</h2>
          <span
            className={state.recorder.active ? "recording-dot" : "field-hint"}
          >
            {state.recorder.active
              ? "Recording"
              : `${state.recorder.requests.length} observed`}
          </span>
        </div>
        <div className="recorder-actions">
          {state.recorder.active ? (
            <button
              className="primary"
              type="button"
              onClick={() => void stopRecording()}
            >
              Stop recording
            </button>
          ) : (
            <button
              className="secondary"
              disabled={loading}
              type="button"
              onClick={() => void startRecording()}
            >
              Start recording
            </button>
          )}
          <button
            className="secondary"
            disabled={loading || state.recorder.requests.length === 0}
            type="button"
            onClick={() => void clearRecording()}
          >
            Clear
          </button>
        </div>
        {view === "Network Recorder" && state.recorder.active && <ResponseSamplesPanel requests={state.recorder.requests} send={send}/>}
        {state.recorder.requests.length === 0 && (
          <p className="empty-state">Start recording and exercise your app to collect requests from the selected tab.</p>
        )}
        {state.recorder.requests.length > 0 && (
          <>
            <div className="recorded-list">
              {state.recorder.requests
                .slice(-25)
                .map((request: RecordedRequest) => (
                  <label className="recorded-request" key={request.id}>
                    <input
                      type="checkbox"
                      checked={selectedRecordings.has(request.id)}
                      onChange={() => toggleRecordingSelection(request.id)}
                    />
                    <span>
                      <b>
                        {request.method} {request.url}
                      </b>
                      <em>
                        {[request.resourceType, request.graphqlOperationName, request.status, request.durationMs === undefined ? undefined : `${request.durationMs} ms`]
                          .filter(Boolean)
                          .join(" · ") || "request"}
                      </em>
                    </span>
                  </label>
                ))}
            </div>
            <button
              className="secondary create-recorded"
              disabled={loading || selectedRecordings.size === 0}
              type="button"
              onClick={() => void createFromRecording()}
            >
              Create scenario from selected
            </button>
            <button
              className="secondary create-recorded"
              disabled={loading || selectedApiRequests.length === 0}
              type="button"
              onClick={openOverrideFromRecording}
            >
              Create data override from selected API requests
            </button>
          </>
        )}
        {state.recorder.events.length > 0 && (
          <div className="recorded-events">
            <span className="field-hint">Journey timeline</span>
            {state.recorder.events.slice(-20).map((event) => (
              <div className="recorded-event" key={event.id}>
                <time>{new Date(event.timestamp).toLocaleTimeString()}</time>
                <span>{describeRecordedEvent(event)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="issues-panel" hidden={view !== "Error Observatory"}>
        <div className="section-heading">
          <h2>Error Observatory</h2>
          <span
            className={
              state.errorMonitor.active ? "recording-dot" : "field-hint"
            }
          >
            {state.errorMonitor.active
              ? "Monitoring"
              : `${findings.length} findings`}
          </span>
        </div>
        <label className="issue-filter">
          View findings
          <select
            value={findingFilter}
            onChange={(event) =>
              setFindingFilter(event.target.value as FindingFilter)
            }
          >
            <option value="all">All findings ({findings.length})</option>
            <option value="correlated">Correlated injections</option>
            <option value="console">Console errors</option>
            <option value="network">Network failures</option>
            <option value="runtime">Runtime errors</option>
            <option value="unhandledrejection">Promise rejections</option>
          </select>
        </label>
        <div className="recorder-actions">
          {state.errorMonitor.active ? (
            <button
              className="primary"
              type="button"
              onClick={() => void stopErrorMonitoring()}
            >
              Stop monitoring
            </button>
          ) : (
            <button
              className="secondary"
              disabled={loading}
              type="button"
              onClick={() => void startErrorMonitoring()}
            >
              Start monitoring
            </button>
          )}
          <button
            className="secondary"
            disabled={loading || state.errorMonitor.issues.length === 0}
            type="button"
            onClick={() => void clearDetectedIssues()}
          >
            Clear
          </button>
        </div>
        <span className="field-hint issue-hint">
          Console, runtime, Promise, and network failures stay local to this
          browser. Review URLs, messages, and screenshots before sharing
          reports.
        </span>
        {visibleFindings.length > 0 && (
          <div className="issues-list">
            {visibleFindings.slice(0, 30).map((finding) => {
              const injection = finding.injectionId
                ? state.errorMonitor.injections.find(
                    (item) => item.id === finding.injectionId,
                  )
                : undefined;
              const scenario = finding.scenarioId
                ? state.scenarios.find((item) => item.id === finding.scenarioId)
                : undefined;
              return (
                <div className="issue-row" key={finding.id}>
                  <div className="issue-meta">
                    <b>{issueTypeLabel(finding.type)}</b>
                    <strong>{finding.count}x</strong>
                    <time>
                      {new Date(finding.lastSeen).toLocaleTimeString()}
                    </time>
                  </div>
                  <span>{finding.message}</span>
                  {(scenario || injection || finding.source) && (
                    <em>
                      {[
                        scenario?.name,
                        injection && `${injection.method} ${injection.url}`,
                        finding.source,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </em>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {findings.length > 0 && visibleFindings.length === 0 && (
          <span className="field-hint empty-filter">No findings match this filter.</span>
        )}
        <div className="observatory-actions">
          <button
            className="secondary"
            type="button"
            disabled={loading}
            onClick={() => void captureScreenshot()}
          >
            Capture screenshot
          </button>
          <button
            className="secondary"
            type="button"
            disabled={loading}
            onClick={exportMarkdown}
          >
            Export Markdown
          </button>
          <button
            className="secondary"
            type="button"
            disabled={loading}
            onClick={exportPdf}
          >
            Print PDF
          </button>
        </div>
        <div className="note-composer">
          <textarea
            value={noteBody}
            maxLength={2000}
            rows={3}
            aria-label="Investigation note"
            placeholder="Add an investigation note"
            onChange={(event) => setNoteBody(event.target.value)}
          />
          {pendingScreenshot && (
            <div className="evidence-preview">
              <img src={pendingScreenshot} alt="Screenshot evidence preview" />
              <button
                className="remove-evidence"
                type="button"
                title="Remove screenshot"
                aria-label="Remove screenshot"
                onClick={() => setPendingScreenshot(null)}
              >
                ×
              </button>
            </div>
          )}
          <button
            className="primary"
            type="button"
            disabled={loading || (!noteBody.trim() && !pendingScreenshot)}
            onClick={() => void createNote()}
          >
            Save note
          </button>
        </div>
        {state.errorMonitor.notes.length > 0 && (
          <div className="notes-list">
            <span className="field-hint">Investigation notes</span>
            {state.errorMonitor.notes
              .slice()
              .reverse()
              .map((note) => (
                <article className="note-entry" key={note.id}>
                  <div className="note-entry-header">
                    <time>{new Date(note.timestamp).toLocaleString()}</time>
                    <button
                      className="remove-evidence"
                      type="button"
                      title="Delete note"
                      aria-label="Delete note"
                      onClick={() => void deleteNote(note.id)}
                    >
                      ×
                    </button>
                  </div>
                  {note.body && <p>{note.body}</p>}
                  {note.screenshotDataUrl && (
                    <img src={note.screenshotDataUrl} alt="Evidence screenshot" />
                  )}
                </article>
              ))}
          </div>
        )}
      </section>
      <section hidden={!scenarioView} className="scenario-panel">
        <div className="section-heading">
          <h2>{showingOverrides ? "Data Overrides" : "Scenarios"}</h2>
          <div className="scenario-tools">
            <input
              ref={scenarioFile}
              type="file"
              accept=".json,application/json"
              aria-label="Scenario JSON file"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void importScenario(file);
              }}
            />
            <button type="button" className="secondary" disabled={loading} onClick={() => scenarioFile.current?.click()}>
              Import JSON
            </button>
            <button
              type="button"
              className="secondary"
              disabled={loading}
              onClick={openNewEditor}
            >
              {showingOverrides ? "+ New override" : "+ New scenario"}
            </button>
          </div>
        </div>
        <details className="recipe-library">
          <summary>Scenario recipes</summary>
          <p>Replace the example endpoint with your app’s URL before activating a recipe.</p>
          <ul>
            {visibleRecipes.map((recipe) => (
              <li key={recipe.name}>
                <button
                  className="scenario recipe"
                  type="button"
                  disabled={loading}
                  aria-label={`Use recipe: ${recipe.name}`}
                  onClick={() => openEditor({
                    ...recipe,
                    id: `custom-${crypto.randomUUID()}`,
                    builtIn: false,
                  })}
                >
                  <b>
                    {recipe.name}
                    <em>{recipe.description}</em>
                  </b>
                  <strong aria-hidden="true">›</strong>
                </button>
              </li>
            ))}
          </ul>
        </details>
        {visibleScenarios.map((s) => (
          <article
            className={s.builtIn ? "scenario-row" : "scenario-row custom-row"}
            key={s.id}
          >
            <button
              className={
                state.activeScenarioId === s.id ? "scenario active" : "scenario"
              }
              disabled={loading}
              aria-pressed={state.enabled && state.activeScenarioId === s.id}
              onClick={() => activate(s)}
            >
              <b>
                {s.name}
                <em>{s.description}</em>
              </b>
              <strong>{state.activeScenarioId === s.id ? "✓" : "›"}</strong>
            </button>
            <button
              className="configure"
              disabled={loading}
              title={`Configure ${s.name}`}
              aria-label={`Configure ${s.name}`}
              onClick={() => openEditor(s)}
            >
              ⚙
            </button>
            {!s.builtIn && (
              <button
                className="configure delete-scenario"
                disabled={loading}
                title={`Delete ${s.name}`}
                aria-label={`Delete ${s.name}`}
                onClick={() => void deleteScenario(s)}
              >
                ×
              </button>
            )}
          </article>
        ))}
      </section>
      {draft && (
        <EditorDialog onCancel={() => setDraft(null)}>
          <form
            className="editor"
            onSubmit={(event) => {
              event.preventDefault();
              void saveDraft();
            }}
          >
            <header className="editor-header">
              <div>
                <h2 id="editor-title">{draft.name || "Scenario settings"}</h2>
              </div>
              <button
                className="close"
                type="button"
                aria-label="Close editor"
                onClick={() => setDraft(null)}
              >
                ×
              </button>
            </header>
            {!draft.builtIn &&
              !state.scenarios.some((scenario) => scenario.id === draft.id) && (
                <div className="field-hint">
                  Custom scenarios are stored only in this browser.
                </div>
              )}
            <label>
              Scenario name
              <input
                value={draft.name}
                maxLength={50}
                onChange={(event) =>
                  updateDraft((scenario) => ({
                    ...scenario,
                    name: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              Description
              <textarea
                value={draft.description}
                maxLength={200}
                rows={2}
                onChange={(event) =>
                  updateDraft((scenario) => ({
                    ...scenario,
                    description: event.target.value,
                  }))
                }
              />
            </label>
            {draft.rules.map((rule, ruleIndex) => (
              <fieldset className="rule-editor" key={rule.id}>
                <legend>
                  <span>{rule.name}</span>
                  {!draft.builtIn && (
                    <button
                      className="remove-rule"
                      type="button"
                      disabled={draft.rules.length === 1}
                      title="Remove rule"
                      aria-label="Remove rule"
                      onClick={() => removeRule(ruleIndex)}
                    >
                      ×
                    </button>
                  )}
                </legend>
                <label>
                  Rule name
                  <input
                    value={rule.name}
                    maxLength={50}
                    onChange={(event) =>
                      updateDraft((scenario) => ({
                        ...scenario,
                        rules: scenario.rules.map((item, index) =>
                          index === ruleIndex
                            ? { ...item, name: event.target.value }
                            : item,
                        ),
                      }))
                    }
                  />
                </label>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(event) =>
                      updateDraft((scenario) => ({
                        ...scenario,
                        rules: scenario.rules.map((item, index) =>
                          index === ruleIndex
                            ? { ...item, enabled: event.target.checked }
                            : item,
                        ),
                      }))
                    }
                  />
                  Rule enabled
                </label>
                <label>
                  Rule action
                  <select
                    value={rule.action.type}
                    onChange={(event) =>
                      updateDraft((scenario) => ({
                        ...scenario,
                        rules: scenario.rules.map((item, index) =>
                          index === ruleIndex
                            ? {
                                ...item,
                                action: createAction(
                                  event.target.value as RuleAction["type"],
                                ),
                              }
                            : item,
                        ),
                      }))
                    }
                  >
                    {ACTION_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type === "sequence" ? "Response sequence" : type}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  URL match
                  <select
                    value={rule.matcher.urlEndpoint === undefined ? "substring" : "exact"}
                    onChange={(event) => {
                      const exact = event.target.value === "exact";
                      updateMatcher(ruleIndex, (matcher) => ({
                        ...matcher,
                        urlIncludes: exact ? undefined : matcher.urlEndpoint || undefined,
                        urlEndpoint: exact ? matcher.urlIncludes ?? "" : undefined,
                      }));
                    }}
                  >
                    <option value="substring">URL contains</option>
                    <option value="exact">Exact origin and path</option>
                  </select>
                </label>
                <label>
                  Request endpoint
                  <input
                    value={rule.matcher.urlEndpoint ?? rule.matcher.urlIncludes ?? ""}
                    list={`request-endpoints-${ruleIndex}`}
                    placeholder={rule.matcher.urlEndpoint === undefined
                      ? "Any endpoint"
                      : "https://example.test/api/items"}
                    maxLength={rule.matcher.urlEndpoint === undefined ? 200 : 4000}
                    onChange={(event) => {
                      const value = event.target.value;
                      updateMatcher(ruleIndex, (matcher) =>
                        matcher.urlEndpoint === undefined
                          ? { ...matcher, urlIncludes: value || undefined }
                          : { ...matcher, urlEndpoint: value },
                      );
                    }}
                  />
                  <datalist id={`request-endpoints-${ruleIndex}`}>
                    {urlOptions.map((url) => <option key={url} value={url} />)}
                  </datalist>
                  {rule.matcher.urlEndpoint !== undefined && (
                    <span className="field-hint">Matches the scheme, host, port and path. Query parameters may vary.</span>
                  )}
                </label>
                <label>
                  GraphQL operation
                  <input
                    value={rule.matcher.graphqlOperationName ?? ""}
                    list={`graphql-operations-${ruleIndex}`}
                    placeholder="Any operation"
                    maxLength={100}
                    onChange={(event) =>
                      updateMatcher(ruleIndex, (matcher) => ({
                        ...matcher,
                        graphqlOperationName: event.target.value || undefined,
                      }))
                    }
                  />
                  <datalist id={`graphql-operations-${ruleIndex}`}>
                    {operationOptions.map((operation) => (
                      <option key={operation} value={operation} />
                    ))}
                  </datalist>
                  <span className="field-hint">
                    Refresh the page after activating the scenario to discover
                    operations and JSON fields.
                  </span>
                </label>
                <div className="choice-group">
                  <span>Methods</span>
                  <div className="choices">
                    {METHODS.map((method) => (
                      <label className="choice" key={method}>
                        <input
                          type="checkbox"
                          checked={
                            rule.matcher.methods?.includes(method) ?? false
                          }
                          onChange={() =>
                            toggleMatcherValue(ruleIndex, "methods", method)
                          }
                        />
                        {method}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="choice-group">
                  <span>Resource types</span>
                  <div className="choices">
                    {RESOURCE_TYPES.map((resourceType) => (
                      <label className="choice" key={resourceType}>
                        <input
                          type="checkbox"
                          checked={
                            rule.matcher.resourceTypes?.includes(
                              resourceType,
                            ) ?? false
                          }
                          onChange={() =>
                            toggleMatcherValue(
                              ruleIndex,
                              "resourceTypes",
                              resourceType,
                            )
                          }
                        />
                        {resourceType}
                      </label>
                    ))}
                  </div>
                </div>
                <label>
                  Probability: {Math.round(rule.action.probability * 100)}%
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={Math.round(rule.action.probability * 100)}
                    onChange={(event) =>
                      updateAction(ruleIndex, (action) => ({
                        ...action,
                        probability: Number(event.target.value) / 100,
                      }))
                    }
                  />
                </label>
                {rule.action.type !== "throttle" && (
                  <>
                    <label className="check-line">
                      <input
                        type="checkbox"
                        checked={rule.maxApplications !== undefined}
                        onChange={(event) =>
                          updateDraft((scenario) => ({
                            ...scenario,
                            rules: scenario.rules.map((item, index) =>
                              index === ruleIndex
                                ? {
                                    ...item,
                                    maxApplications: event.target.checked
                                      ? (item.maxApplications ?? 1)
                                      : undefined,
                                  }
                                : item,
                            ),
                          }))
                        }
                      />
                      Limit applications per activation
                    </label>
                    {rule.maxApplications !== undefined && (
                      <label>
                        Maximum applications
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          step="1"
                          value={rule.maxApplications}
                          onChange={(event) =>
                            updateDraft((scenario) => ({
                              ...scenario,
                              rules: scenario.rules.map((item, index) =>
                                index === ruleIndex
                                  ? {
                                      ...item,
                                      maxApplications: Number(
                                        event.target.value,
                                      ),
                                    }
                                  : item,
                              ),
                            }))
                          }
                        />
                        <span className="field-hint">
                          Resets when this scenario is activated.
                        </span>
                      </label>
                    )}
                  </>
                )}
                {rule.action.type === "throttle" && (
                  <span className="field-hint">
                    Throttle is a tab-level setting and has no per-request
                    application limit.
                  </span>
                )}
                {rule.action.type === "error" && (
                  <label>
                    HTTP status
                    <select
                      value={rule.action.status}
                      onChange={(event) =>
                        updateAction(ruleIndex, (action) =>
                          action.type === "error"
                            ? {
                                ...action,
                                status: Number(
                                  event.target.value,
                                ) as (typeof STATUS_CODES)[number],
                              }
                            : action,
                        )
                      }
                    >
                      {STATUS_CODES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {rule.action.type === "delay" && (
                  <label>
                    Delay (ms)
                    <input
                      type="number"
                      min="0"
                      max="60000"
                      value={rule.action.delayMs}
                      onChange={(event) =>
                        updateAction(ruleIndex, (action) =>
                          action.type === "delay"
                            ? { ...action, delayMs: Number(event.target.value) }
                            : action,
                        )
                      }
                    />
                  </label>
                )}
                {rule.action.type === "timeout" && (
                  <label>
                    Timeout (ms)
                    <input
                      type="number"
                      min="100"
                      max="60000"
                      value={rule.action.timeoutMs}
                      onChange={(event) =>
                        updateAction(ruleIndex, (action) =>
                          action.type === "timeout"
                            ? { ...action, timeoutMs: Number(event.target.value) }
                            : action,
                        )
                      }
                    />
                    <span className="field-hint">
                      Fails the request with a network timeout after the selected interval.
                    </span>
                  </label>
                )}
                {rule.action.type === "throttle" && (
                  <div className="input-grid">
                    <label>
                      Latency (ms)
                      <input
                        type="number"
                        min="0"
                        max="10000"
                        value={rule.action.latencyMs}
                        onChange={(event) =>
                          updateAction(ruleIndex, (action) =>
                            action.type === "throttle"
                              ? {
                                  ...action,
                                  latencyMs: Number(event.target.value),
                                }
                              : action,
                          )
                        }
                      />
                    </label>
                    <label>
                      Download (KB/s)
                      <input
                        type="number"
                        min="1"
                        max="50000"
                        value={rule.action.downloadKbps}
                        onChange={(event) =>
                          updateAction(ruleIndex, (action) =>
                            action.type === "throttle"
                              ? {
                                  ...action,
                                  downloadKbps: Number(event.target.value),
                                }
                              : action,
                          )
                        }
                      />
                    </label>
                    <label>
                      Upload (KB/s)
                      <input
                        type="number"
                        min="1"
                        max="50000"
                        value={rule.action.uploadKbps}
                        onChange={(event) =>
                          updateAction(ruleIndex, (action) =>
                            action.type === "throttle"
                              ? {
                                  ...action,
                                  uploadKbps: Number(event.target.value),
                                }
                              : action,
                          )
                        }
                      />
                    </label>
                  </div>
                )}
                {rule.action.type === "sequence" && (
                  <SequenceEditor
                    bodies={rule.action.bodies}
                    onChange={(bodies) => updateAction(ruleIndex, (action) =>
                      action.type === "sequence" ? { ...action, bodies } : action,
                    )}
                  />
                )}
                {rule.action.type === "mutate" && (
                  <div className="mutation-list">
                    <span>Response operations</span>
                    <datalist id={`json-paths-${ruleIndex}`}>
                      {jsonPathOptions.map((path) => <option key={path} value={path} />)}
                    </datalist>
                    {rule.action.mutations.map((mutation, mutationIndex) => (
                      <div
                        className="mutation-row"
                        key={`${rule.id}-${mutationIndex}`}
                      >
                        <select
                          aria-label={`Operation ${mutationIndex + 1}`}
                          value={mutation.op}
                          onChange={(event) => {
                            const op = event.target.value as JsonMutation["op"];
                            const next: JsonMutation =
                              op === "type_mismatch"
                                ? {
                                    op,
                                    path: mutation.path,
                                    targetType: "string",
                                  }
                                : op === "set"
                                  ? { op, path: mutation.path, json: "null" }
                                  : { op, path: mutation.path };
                            updateAction(ruleIndex, (action) =>
                              action.type === "mutate"
                                ? {
                                    ...action,
                                    mutations: action.mutations.map(
                                      (item, index) =>
                                        index === mutationIndex ? next : item,
                                    ),
                                  }
                                : action,
                            );
                          }}
                        >
                          {MUTATION_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {type === "set" ? "Set JSON value" : type.replaceAll("_", " ")}
                            </option>
                          ))}
                        </select>
                        <input
                          aria-label={`JSON Pointer ${mutationIndex + 1}`}
                          list={`json-paths-${ruleIndex}`}
                          maxLength={2048}
                          placeholder="Whole response"
                          value={mutation.path}
                          onChange={(event) =>
                            updateAction(ruleIndex, (action) =>
                              action.type === "mutate"
                                ? {
                                    ...action,
                                    mutations: action.mutations.map(
                                      (item, index) =>
                                        index === mutationIndex
                                          ? {
                                              ...item,
                                              path: event.target.value,
                                            }
                                          : item,
                                    ),
                                  }
                                : action,
                            )
                          }
                        />
                        {mutation.op === "set" && (
                          <label className="replacement-json">
                            Replacement JSON
                            <textarea
                              rows={3}
                              maxLength={16384}
                              spellCheck={false}
                              value={mutation.json}
                              onChange={(event) => {
                                const json = event.target.value;
                                updateAction(ruleIndex, (action) =>
                                  action.type === "mutate"
                                    ? {
                                        ...action,
                                        mutations: action.mutations.map((item, index) =>
                                          index === mutationIndex && item.op === "set"
                                            ? { ...item, json }
                                            : item,
                                        ),
                                      }
                                    : action,
                                );
                              }}
                            />
                          </label>
                        )}
                        {mutation.op === "type_mismatch" && (
                          <select
                            value={mutation.targetType}
                            onChange={(event) =>
                              updateAction(ruleIndex, (action) =>
                                action.type === "mutate"
                                  ? {
                                      ...action,
                                      mutations: action.mutations.map(
                                        (item, index) =>
                                          index === mutationIndex &&
                                          item.op === "type_mismatch"
                                            ? {
                                                ...item,
                                                targetType: event.target
                                                  .value as (typeof TARGET_TYPES)[number],
                                              }
                                            : item,
                                      ),
                                    }
                                  : action,
                              )
                            }
                          >
                            {TARGET_TYPES.map((type) => (
                              <option key={type} value={type}>
                                {type}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          className="remove"
                          aria-label={`Remove operation ${mutationIndex + 1}`}
                          type="button"
                          disabled={
                            rule.action.type !== "mutate" ||
                            rule.action.mutations.length === 1
                          }
                          onClick={() =>
                            updateAction(ruleIndex, (action) =>
                              action.type === "mutate"
                                ? {
                                    ...action,
                                    mutations: action.mutations.filter(
                                      (_, index) => index !== mutationIndex,
                                    ),
                                  }
                                : action,
                            )
                          }
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <button
                      className="secondary"
                      type="button"
                      onClick={() =>
                        updateAction(ruleIndex, (action) =>
                          action.type === "mutate"
                            ? {
                                ...action,
                                mutations: [
                                  ...action.mutations,
                                  { op: "remove", path: "/field" },
                                ],
                              }
                            : action,
                        )
                      }
                    >
                      + Add mutation
                    </button>
                    <p className="field-hint">
                      Leave the pointer blank to replace the whole response. Use /items/0
                      for an element, /items/- to append, or /items/* for every element.
                    </p>
                    <MutationPreview mutations={rule.action.mutations} />
                  </div>
                )}
              </fieldset>
            ))}
            {!draft.builtIn && (
              <button
                className="secondary add-rule"
                type="button"
                onClick={addRule}
              >
                + Add rule
              </button>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="editor-actions">
              {draft.builtIn && (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => void resetDraft()}
                >
                  Reset defaults
                </button>
              )}
              <button className="secondary export-scenario" type="button" onClick={exportScenario}>
                Export JSON
              </button>
              <button
                className="secondary"
                type="button"
                onClick={() => setDraft(null)}
              >
                Cancel
              </button>
              <button className="primary" type="submit">
                Save changes
              </button>
            </div>
          </form>
        </EditorDialog>
      )}
    </main>
  );
}
const hotWindow = window as typeof window & {
  __faultlabRoot?: ReturnType<typeof createRoot>;
};
const appRoot =
  hotWindow.__faultlabRoot ?? createRoot(document.getElementById("root")!);
hotWindow.__faultlabRoot = appRoot;
appRoot.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
