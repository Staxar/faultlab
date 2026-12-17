import {
  applyJsonMutations,
  collectJsonPaths,
  getGraphqlOperationName,
  getSequenceReplacement,
  isResponseAction,
  shouldApply,
  type FaultRule,
  type DetectedIssue,
  type FaultInjection,
  type RecordedEvent,
  type RecordedRequest,
  type ResponseAction,
  type RequestContext,
  type RuleFeedbackReason,
} from "@faultlab/core";

import { RuleFeedbackStore } from "./rule-feedback";
import { SessionLifecycle, type SessionToken } from "./session-lifecycle";
import { PassiveCapture } from "./passive-capture";
import { RequestMetadata } from "./request-metadata";
import { ResponseSamples, SAMPLE_BYTES, SAMPLE_TOTAL_BYTES } from "./response-samples";

const MAX_PENDING_SEQUENCE_RESPONSES = 16;
const MAX_MUTATION_BODY_BYTES = 5 * 1024 * 1024;
const MAX_RECORDED_EVENTS = 500;
const MAX_DETECTED_ISSUES = 500;

type ResponseHeader = { name: string; value: string };

type RequestPausedEvent = {
  requestId: string;
  request: {
    url: string;
    method: string;
    postData?: string;
  };
  resourceType?: string;
  responseStatusCode?: number;
  responsePhrase?: string;
  responseHeaders?: ResponseHeader[];
  networkId?: string;
};

export class ChromeNetworkAdapter {
  private readonly session = new SessionLifecycle();
  get attachedTabId(): number | null { return this.session.tabId; }
  private get recording(): boolean { return this.session.recording; }
  private get monitoring(): boolean { return this.session.monitoring; }
  private rules: FaultRule[] = [];
  private pendingTimeouts = new Map<ReturnType<typeof setTimeout>, string>();
  private operation = Promise.resolve();
  private observedUrls = new Set<string>();
  private observedGraphqlOperations = new Set<string>();
  private observedJsonPaths = new Set<string>();
  private responseQueues = new Map<string, { tail: Promise<void>; pending: number }>();
  private applicationCounts = new Map<string, number>();
  private readonly feedback = new RuleFeedbackStore();
  private readonly capture = new PassiveCapture();
  private readonly requestMetadata = new RequestMetadata();
  private readonly samples = new ResponseSamples();
  private networkEnabled = false;
  private fetchEnabled = false;
  private runtimeEnabled = false;
  private throttled = false;
  private responseTasks = new Set<Promise<void>>();
  private recordedEvents: RecordedEvent[] = [];
  private restoredRecordedRequests = false;
  private detectedIssues: DetectedIssue[] = [];
  private restoredDetectedIssues = false;
  private faultInjections: FaultInjection[] = [];
  private scenarioId: string | undefined;

  constructor() {
    chrome.debugger.onEvent.addListener((source, method, params) => {
      if (source.tabId == null) return;
      if (method === "Fetch.requestPaused") {
        void this.handleRequest(source.tabId, params as RequestPausedEvent);
      } else if (method === "Network.requestWillBeSent") {
        this.handleNetworkRequest(source.tabId, params as Parameters<PassiveCapture["request"]>[0]);
      } else if (method === "Network.responseReceived") {
        if (this.recording && source.tabId === this.attachedTabId) {
          this.capture.response(params as Parameters<PassiveCapture["response"]>[0]);
          const event=params as {requestId?:unknown; response?:{mimeType?:unknown}};
          this.samples.response(event.requestId,event.response?.mimeType);
        }
      } else if (method === "Network.loadingFinished") {
        const event = params as {requestId?: unknown; timestamp?: unknown; encodedDataLength?:unknown};
        if(source.tabId===this.attachedTabId)this.requestMetadata.finish(event.requestId);
        if (this.recording && source.tabId === this.attachedTabId) {
          this.capture.finish(event.requestId,event.timestamp);
          const tabId=source.tabId;
          const requestId=event.requestId;
          if(typeof requestId==="string")void this.samples.finish(requestId,event.encodedDataLength,async()=>
            await chrome.debugger.sendCommand({tabId},"Network.getResponseBody",{requestId}) as {body?:unknown;base64Encoded?:unknown});
        }
      } else if (method === "Runtime.consoleAPICalled") {
        this.handleConsoleIssue(
          source.tabId,
          params as Record<string, unknown>,
        );
      } else if (method === "Runtime.exceptionThrown") {
        this.handleRuntimeIssue(
          source.tabId,
          params as Record<string, unknown>,
        );
      } else if (method === "Network.loadingFailed") {
        const event = params as {requestId?: unknown; timestamp?: unknown};
        if(source.tabId===this.attachedTabId)this.requestMetadata.finish(event.requestId);
        if (this.recording && source.tabId === this.attachedTabId) {
          this.capture.finish(event.requestId,event.timestamp);
          this.samples.fail(event.requestId);
        }
        this.handleNetworkIssue(
          source.tabId,
          params as Record<string, unknown>,
        );
      }
    });

    chrome.debugger.onDetach.addListener((source) => {
      if (source.tabId != null && this.session.detach(source.tabId)) {
        this.capture.stop();
        this.samples.setEnabled(false);
        this.networkEnabled = this.fetchEnabled = this.runtimeEnabled = this.throttled = false;
        this.responseTasks.clear();
        this.rules = [];
        this.scenarioId = undefined;
        this.applicationCounts = new Map();
        this.feedback.reset();
        this.responseQueues.clear();
        void this.clearPendingTimeouts();
        this.resetDiscoveredData();
      }
    });
  }

  async applyRules(
    tabId: number,
    rules: FaultRule[],
    recording = false,
    monitoring = false,
    scenarioId?: string,
    forceReset = false,
  ): Promise<void> {
    const operation = this.operation.then(() =>
      this.applyRulesNow(tabId, rules, recording, monitoring, scenarioId, forceReset),
    );
    this.operation = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  // onDetach is not emitted for every explicit detach initiated by this extension.
  // Probe our own CDP session, not getTargets() (another debugger can be attached).
  async verifyAttachment(): Promise<void> {
    const operation = this.operation.then(async () => {
      const tabId = this.attachedTabId;
      if (tabId === null) return;
      const token = this.session.token(tabId);
      if (!token) return;
      try {
        await chrome.debugger.sendCommand({ tabId }, "Runtime.getHeapUsage");
      } catch {
        if (this.session.sameAttachment(token)) await this.stopNow();
      }
    });
    this.operation = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  async stop(): Promise<void> {
    const operation = this.operation.then(() => this.stopNow());
    this.operation = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  getRuleFeedback() { return this.feedback.snapshot(this.scenarioId); }

  private finishFeedback(token:SessionToken,rule:FaultRule,outcome:"applied"|"skipped"|"errors",reason?:RuleFeedbackReason):void {
    if(this.session.isCurrent(token))this.feedback.finish(rule.id,outcome,reason);
  }

  getGraphqlOperations(): string[] {
    return [...this.observedGraphqlOperations].sort();
  }

  getRecordedRequests(): RecordedRequest[] {
    return this.capture.list();
  }

  getRecordedEvents(): RecordedEvent[] {
    return [...this.recordedEvents];
  }

  getDetectedIssues(): DetectedIssue[] {
    return [...this.detectedIssues];
  }

  getFaultInjections(): FaultInjection[] {
    return [...this.faultInjections];
  }

  async captureScreenshot(tabId: number): Promise<string> {
    const alreadyAttached = this.attachedTabId === tabId;
    if (!alreadyAttached) {
      await chrome.debugger.attach({ tabId }, "1.3");
    }

    try {
      const result = (await chrome.debugger.sendCommand(
        { tabId },
        "Page.captureScreenshot",
        { format: "jpeg", quality: 70 },
      )) as { data?: unknown };
      if (typeof result.data !== "string" || result.data.length === 0) {
        throw new Error("Chrome did not return screenshot data");
      }
      return `data:image/jpeg;base64,${result.data}`;
    } finally {
      if (!alreadyAttached) {
        try {
          await chrome.debugger.detach({ tabId });
        } catch (error) {
          console.warn(
            "FaultLab could not detach after capturing a screenshot",
            error,
          );
        }
      }
    }
  }

  get sampleCaptureEnabled() { return this.samples.enabled; }
  setSampleCapture(enabled: boolean): void { this.samples.setEnabled(enabled); }
  getResponseSample(id: string) { return this.samples.get(id); }
  clearResponseSamples(): void { this.samples.clear(); }

  clearRecordedRequests(): void {
    this.samples.clear();
    this.capture.clear();
    this.recordedEvents = [];
  }

  clearDetectedIssues(): void {
    this.detectedIssues = [];
    this.faultInjections = [];
  }

  restoreDetectedIssues(
    issues: DetectedIssue[],
    injections: FaultInjection[] = [],
  ): void {
    if (this.restoredDetectedIssues) return;
    this.restoredDetectedIssues = true;
    this.detectedIssues = issues.slice(-MAX_DETECTED_ISSUES);
    this.faultInjections = injections.slice(-MAX_DETECTED_ISSUES);
  }

  restoreRecordedRequests(
    requests: RecordedRequest[],
    events: RecordedEvent[] = [],
  ): void {
    if (this.restoredRecordedRequests) return;
    this.restoredRecordedRequests = true;
    this.capture.restore(requests);
    this.recordedEvents = events.slice(-MAX_RECORDED_EVENTS);
  }

  recordEvent(tabId: number, event: RecordedEvent): boolean {
    if (!this.recording || this.attachedTabId !== tabId) return false;
    this.recordedEvents.push(event);
    if (this.recordedEvents.length > MAX_RECORDED_EVENTS) {
      this.recordedEvents.shift();
    }
    return true;
  }

  recordReportedIssue(
    tabId: number,
    issue: Omit<DetectedIssue, "tabId">,
  ): boolean {
    if (!this.monitoring || this.attachedTabId !== tabId) return false;
    this.detectedIssues.push(
      this.withCorrelation({
        id: issue.id,
        timestamp: issue.timestamp,
        tabId,
        type: issue.type,
        message: issue.message,
        ...(issue.source === undefined ? {} : { source: issue.source }),
        ...(issue.url === undefined ? {} : { url: issue.url }),
        ...(issue.status === undefined ? {} : { status: issue.status }),
      }),
    );
    if (this.detectedIssues.length > MAX_DETECTED_ISSUES) {
      this.detectedIssues.shift();
    }
    return true;
  }

  getDiscoveredData(): {
    urls: string[];
    graphqlOperations: string[];
    jsonPaths: string[];
  } {
    return {
      urls: [...this.observedUrls].sort(),
      graphqlOperations: this.getGraphqlOperations(),
      jsonPaths: [...this.observedJsonPaths].sort(),
    };
  }

  clearDiscoveredData(tabId: number): void {
    if (!this.session.navigate(tabId)) return;
    // Do not let delayed work from a previous document affect the new one.
    void this.clearPendingTimeouts(tabId);
    this.responseQueues.clear();
    this.capture.navigate();
    this.samples.clear();
    this.resetDiscoveredData();
  }

  private resetDiscoveredData(): void {
    this.requestMetadata.clear();
    this.observedUrls.clear();
    this.observedGraphqlOperations.clear();
    this.observedJsonPaths.clear();
  }

  private async applyRulesNow(
    tabId: number,
    rules: FaultRule[],
    recording: boolean,
    monitoring: boolean,
    scenarioId?: string,
    forceReset = false,
  ): Promise<void> {
    const sameRules =
      !forceReset &&
      this.attachedTabId === tabId &&
      this.scenarioId === scenarioId &&
      JSON.stringify(this.rules) === JSON.stringify(rules);
    if (sameRules && this.recording === recording && this.monitoring === monitoring) {
      return;
    }
    if (this.attachedTabId !== tabId) {
      await this.stopNow();
      this.observedUrls.clear();
      this.observedGraphqlOperations.clear();
      this.observedJsonPaths.clear();
      try {
        await chrome.debugger.attach({ tabId }, "1.3");
        this.session.attach(tabId);
      } catch (error) {
        await this.stopNow();
        console.warn("FaultLab could not attach to the selected tab", error);
        throw error;
      }
    }

    const token = this.session.token(tabId);
    if (!token) throw new Error("Debugger detached before configuration");
    // Invalidate old rules before awaiting CDP commands. In-flight body reads
    // must continue unmodified if a replacement configuration starts.
    if (!sameRules) {
      this.rules = [];
      this.applicationCounts = new Map();
      this.feedback.reset(rules);
      this.responseQueues.clear();
    }
    const wasRecording = this.recording;
    this.session.configure({ recording, monitoring, injection: !!scenarioId }, !sameRules);
    if (recording && !wasRecording) this.capture.start(crypto.randomUUID());
    if (!recording && wasRecording) { this.capture.stop(); this.samples.setEnabled(false); }
    try {
      if (!this.networkEnabled) {
        await chrome.debugger.sendCommand({tabId}, "Network.enable", {maxPostDataSize: 16384,maxTotalBufferSize:SAMPLE_TOTAL_BYTES,maxResourceBufferSize:SAMPLE_BYTES});
        this.networkEnabled = true;
      }
      if (!sameRules) {
        await this.clearPendingTimeouts(tabId);
        if (!scenarioId && this.fetchEnabled) {
          await Promise.allSettled([...this.responseTasks]);
          await chrome.debugger.sendCommand({tabId}, "Fetch.disable");
          this.fetchEnabled = false;
        }
        if (scenarioId && !this.fetchEnabled) {
          await chrome.debugger.sendCommand({tabId}, "Fetch.enable", {
            patterns: [{requestStage:"Request"},{requestStage:"Response"}],
          });
          this.fetchEnabled = true;
        }
        let throttle:FaultRule|undefined;
        for(const candidate of rules){
          if(!candidate.enabled||candidate.action.type!=="throttle")continue;
          this.feedback.match(candidate.id);
          if(throttle)this.feedback.finish(candidate.id,"skipped","shadowed");
          else if(!shouldApply(candidate.action.probability))this.feedback.finish(candidate.id,"skipped","probability");
          else throttle=candidate;
        }
        // Observation must not change network conditions, including a reset.
        if (throttle || this.throttled) {
          this.throttled = true;
          await chrome.debugger.sendCommand(
          { tabId },
          "Network.emulateNetworkConditions",
          throttle?.action.type === "throttle"
            ? {
                offline: false,
                latency: Math.max(0, throttle.action.latencyMs),
                downloadThroughput:
                  Math.max(0, throttle.action.downloadKbps) * 1024,
                uploadThroughput: Math.max(0, throttle.action.uploadKbps) * 1024,
              }
            : {
                offline: false,
                latency: 0,
                downloadThroughput: -1,
                uploadThroughput: -1,
              },
          );
          this.throttled = throttle !== undefined;
          if(throttle)this.feedback.finish(throttle.id,"applied");
        }
      }
      if (monitoring && !this.runtimeEnabled) {
        await chrome.debugger.sendCommand({ tabId }, "Runtime.enable");
        this.runtimeEnabled = true;
      } else if (!monitoring && this.runtimeEnabled) {
        await chrome.debugger.sendCommand({tabId}, "Runtime.disable");
        this.runtimeEnabled = false;
      }
      if (!this.session.sameAttachment(token)) throw new Error("Debugger detached during configuration");
      this.scenarioId = scenarioId;
      this.rules = rules;
    } catch (error) {
      await this.stopNow();
      console.warn("FaultLab could not configure the selected tab", error);
      throw error;
    }
  }

  private async stopNow(): Promise<void> {
    this.rules = [];
    this.scenarioId = undefined;
    this.applicationCounts = new Map();
    this.feedback.reset();
    this.responseQueues.clear();
    const tabId = this.attachedTabId;
    if (tabId == null) { await this.clearPendingTimeouts(); return; }
    this.session.configure({ recording: false, monitoring: false, injection: false }, true);
    this.capture.stop();
    this.samples.setEnabled(false);
    await this.clearPendingTimeouts(tabId);
    if (this.fetchEnabled) {
      await Promise.allSettled([...this.responseTasks]);
      try { await chrome.debugger.sendCommand({tabId},"Fetch.disable"); }
      catch (error) { console.warn("FaultLab could not disable interception",error); }
    }
    try {
      if (this.throttled) await chrome.debugger.sendCommand(
        { tabId },
        "Network.emulateNetworkConditions",
        {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        },
      );
    } catch (error) {
      console.warn("FaultLab could not reset network conditions", error);
    }
    try {
      await chrome.debugger.detach({ tabId });
    } catch (error) {
      console.warn("FaultLab could not detach from the selected tab", error);
    } finally {
      this.session.detach(tabId);
      this.networkEnabled = this.fetchEnabled = this.runtimeEnabled = this.throttled = false;
      this.responseTasks.clear();
      this.resetDiscoveredData();
    }
  }

  private observeEndpoint(url: string, operation?: string): void {
    const endpoint = url.length <= 4000 ? normalizeEndpoint(url) : undefined;
    if(endpoint && this.observedUrls.size < 500) this.observedUrls.add(endpoint);
    if(operation && /^[_A-Za-z][_0-9A-Za-z]{0,99}$/.test(operation) && this.observedGraphqlOperations.size < 500) this.observedGraphqlOperations.add(operation);
  }

  private handleNetworkRequest(tabId: number, event: Parameters<PassiveCapture["request"]>[0]): void {
    if (this.attachedTabId !== tabId || !event.request || typeof event.request.url !== "string") return;
    this.requestMetadata.observe(event);
    const post = event.request.postData;
    const operation = typeof post === "string" && post.length <= 16384 ? getGraphqlOperationName(post) : undefined;
    this.observeEndpoint(event.request.url,operation);
    if(this.recording) {
      // The next hop might not be an eligible API request; never attach its
      // response to a previous hop's sample.
      if(event.redirectResponse && typeof event.requestId==="string") this.samples.redirect(event.requestId);
      const record=this.capture.request(event);
      if(record && typeof event.requestId==="string" && ["fetch","xhr"].includes(record.resourceType??"")) this.samples.begin(event.requestId,record.id);
    }
  }

  private async handleRequest(
    tabId: number,
    event: RequestPausedEvent,
  ): Promise<void> {
    const token = this.session.token(tabId);
    if (!token) return;
    const counts = this.applicationCounts;
    let selected:FaultRule|undefined;

    try {
      const context = this.requestMetadata.resolve(event);
      const {graphqlOperationName}=context;
      // Keep legacy discovery for requests paused before Network events arrive.
      // Recorder entries come exclusively from the passive Network domain.
      this.observeEndpoint(event.request.url,graphqlOperationName);

      if (event.responseStatusCode != null) {
        const task = this.handleResponse(tabId,event,token,context);
        this.responseTasks.add(task);
        try { await task; } finally { this.responseTasks.delete(task); }
        return;
      }

      const rule=this.feedback.select(this.rules,context,false,candidate=>this.hasRemainingApplications(candidate));
      if(!rule||!shouldApply(rule.action.probability)){
        if(rule)this.finishFeedback(token,rule,"skipped","probability");
        await chrome.debugger.sendCommand({tabId},"Fetch.continueRequest",{requestId:event.requestId});
        return;
      }
      selected=rule;

      if (rule.action.type === "error") {
        await chrome.debugger.sendCommand({ tabId }, "Fetch.fulfillRequest", {
          requestId: event.requestId,
          responseCode: rule.action.status,
          responseHeaders: [
            { name: "Content-Type", value: "application/json" },
          ],
          body: btoa(JSON.stringify({ error: "Fault injected by FaultLab" })),
        });
        if (this.session.isCurrent(token) && counts === this.applicationCounts) {
          this.recordApplication(rule);
          this.finishFeedback(token,rule,"applied");
          this.recordFaultInjection(tabId, event, rule, rule.action.status);
        }
        return;
      }

      if (rule.action.type === "offline") {
        await chrome.debugger.sendCommand({ tabId }, "Fetch.failRequest", {
          requestId: event.requestId,
          errorReason: "InternetDisconnected",
        });
        if (this.session.isCurrent(token) && counts === this.applicationCounts) {
          this.recordApplication(rule);
          this.finishFeedback(token,rule,"applied");
          this.recordFaultInjection(tabId, event, rule);
        }
        return;
      }

      if (rule.action.type === "throttle") {
        await chrome.debugger.sendCommand({ tabId }, "Fetch.continueRequest", {
          requestId: event.requestId,
        });
        return;
      }

      if (rule.action.type === "timeout") {
        const applicationCounts = this.applicationCounts;
        const timeout = setTimeout(() => {
          this.pendingTimeouts.delete(timeout);
          if (!this.session.isCurrent(token)) {
            if (this.session.sameAttachment(token)) void this.continuePausedRequest(tabId, event, false);
            return;
          }
          void chrome.debugger
            .sendCommand({ tabId }, "Fetch.failRequest", {
              requestId: event.requestId,
              errorReason: "TimedOut",
            })
            .then(() => {
              if (this.session.isCurrent(token) && applicationCounts === this.applicationCounts) {
                this.finishFeedback(token,rule,"applied");
                this.recordFaultInjection(tabId, event, rule);
              }
            })
            .catch((error) => {
              this.finishFeedback(token,rule,"errors","command-failed");
              console.warn("FaultLab could not time out request", error);
              if (this.session.sameAttachment(token)) return this.continuePausedRequest(tabId, event, false);
            });
        }, Math.max(100, rule.action.timeoutMs));
        this.recordApplication(rule);
        this.pendingTimeouts.set(timeout, event.requestId);
        return;
      }

      if (rule.action.type !== "delay") {
        await chrome.debugger.sendCommand({ tabId }, "Fetch.continueRequest", {
          requestId: event.requestId,
        });
        return;
      }

      const timeout = setTimeout(
        () => {
          this.pendingTimeouts.delete(timeout);
          if (!this.session.isCurrent(token)) {
            if (this.session.sameAttachment(token)) void this.continuePausedRequest(tabId, event, false);
            return;
          }
          void chrome.debugger
            .sendCommand({ tabId }, "Fetch.continueRequest", {
              requestId: event.requestId,
            })
            .then(()=>this.finishFeedback(token,rule,"applied"))
            .catch((error)=>{this.finishFeedback(token,rule,"errors","command-failed");console.warn("FaultLab could not continue delayed request",error);});
        },
        Math.max(0, rule.action.delayMs),
      );
      this.recordApplication(rule);
      this.recordFaultInjection(tabId, event, rule);
      this.pendingTimeouts.set(timeout, event.requestId);
    } catch (error) {
      if(selected)this.finishFeedback(token,selected,"errors","command-failed");
      console.warn("FaultLab could not handle intercepted request", error);
      if (this.session.sameAttachment(token)) await this.continuePausedRequest(
        tabId, event, event.responseStatusCode != null,
      );
    }
  }

  private async handleResponse(
    tabId: number,
    event: RequestPausedEvent,
    token: SessionToken,
    context: RequestContext,
  ): Promise<void> {
    const continueResponse = () =>
      this.continuePausedRequest(tabId, event, true);
    const rule=this.feedback.select(this.rules,context,true,candidate=>candidate.action.type==="sequence"||this.hasRemainingApplications(candidate));
    if(!rule||!isResponseAction(rule.action)){await continueResponse();return;}
    if(!shouldApply(rule.action.probability)){this.finishFeedback(token,rule,"skipped","probability");await continueResponse();return;}
    if(event.request.method==="HEAD"||[204,205,304].includes(event.responseStatusCode??0)){
      this.finishFeedback(token,rule,"skipped","no-body");await continueResponse();return;
    }

    const { action } = rule;
    const applicationCounts = this.applicationCounts;
    if (action.type === "mutate") {
      await this.applyResponseRule(tabId, event, rule, action, applicationCounts, token);
      return;
    }

    // Serialize body reads and fulfillment for each sequence in response interception order.
    let queue = this.responseQueues.get(rule.id);
    if (!queue) {
      queue = { tail: Promise.resolve(), pending: 0 };
      this.responseQueues.set(rule.id, queue);
    }
    if (queue.pending >= MAX_PENDING_SEQUENCE_RESPONSES) {
      this.finishFeedback(token,rule,"skipped","queue-full");
      await continueResponse();
      return;
    }
    queue.pending += 1;
    const operation = queue.tail.then(() =>
      this.applyResponseRule(tabId, event, rule, action, applicationCounts, token),
    );
    queue.tail = operation.catch(() => undefined);
    try {
      await operation;
    } finally {
      queue.pending -= 1;
      if (!queue.pending && this.responseQueues.get(rule.id) === queue) {
        this.responseQueues.delete(rule.id);
      }
    }
  }

  private async applyResponseRule(
    tabId: number,
    event: RequestPausedEvent,
    rule: FaultRule,
    action: ResponseAction,
    applicationCounts: Map<string, number>,
    token: SessionToken,
  ): Promise<void> {
    if (!this.session.sameAttachment(token)) return;
    const continueResponse = () => this.session.sameAttachment(token) ? this.continuePausedRequest(tabId, event, true) : Promise.resolve();
    const completed = applicationCounts.get(rule.id) ?? 0;
    if (
      !this.session.isCurrent(token) || applicationCounts !== this.applicationCounts ||
      !this.hasRemainingApplications(rule) ||
      (action.type === "sequence" && completed >= action.bodies.length)
    ) {
      if(applicationCounts===this.applicationCounts)this.finishFeedback(token,rule,"skipped","limit");
      await continueResponse();
      return;
    }

    let responseBody: string;
    try {
      const result = (await chrome.debugger.sendCommand(
        { tabId },
        "Fetch.getResponseBody",
        { requestId: event.requestId },
      )) as { body: string; base64Encoded?: boolean };
      responseBody = result.base64Encoded
        ? decodeBase64Utf8(result.body)
        : result.body;
    } catch (error) {
      this.finishFeedback(token,rule,"errors","read-failed");
      console.warn("FaultLab could not read the response body", error);
      await continueResponse();
      return;
    }

    if (
      new TextEncoder().encode(responseBody).byteLength >
      MAX_MUTATION_BODY_BYTES
    ) {
      this.finishFeedback(token,rule,"skipped","body-too-large");
      console.warn("FaultLab skipped mutation for a response larger than 5 MB");
      await continueResponse();
      return;
    }

    if (!this.session.isCurrent(token) || applicationCounts !== this.applicationCounts || !this.hasRemainingApplications(rule)) {
      if(applicationCounts===this.applicationCounts)this.finishFeedback(token,rule,"skipped","limit");
      await continueResponse();
      return;
    }

    try{JSON.parse(responseBody);}catch{this.finishFeedback(token,rule,"skipped","invalid-json");await continueResponse();return;}

    for (const path of collectJsonPaths(responseBody)) {
      if (this.observedJsonPaths.size >= 2000) break;
      this.observedJsonPaths.add(path);
    }

    const mutatedBody = action.type === "sequence"
      ? getSequenceReplacement(action, completed, responseBody)
      : applyJsonMutations(responseBody, action.mutations);
    if (mutatedBody === undefined || (action.type === "mutate" && mutatedBody === responseBody)) {
      this.finishFeedback(token,rule,"skipped","unchanged");
      await continueResponse();
      return;
    }

    if (action.type === "mutate") this.recordApplication(rule);
    try {
      await chrome.debugger.sendCommand({ tabId }, "Fetch.fulfillRequest", {
        requestId: event.requestId,
        responseCode: event.responseStatusCode,
        responsePhrase: event.responsePhrase,
        responseHeaders: responseHeadersForBody(event.responseHeaders),
        body: encodeBase64Utf8(mutatedBody),
      });
      if (this.session.isCurrent(token) && applicationCounts === this.applicationCounts) {
        if (action.type === "sequence") applicationCounts.set(rule.id, completed + 1);
        this.finishFeedback(token,rule,"applied");
        this.recordFaultInjection(tabId, event, rule);
      }
    } catch (error) {
      if (action.type === "mutate" && rule.maxApplications !== undefined) {
        applicationCounts.set(rule.id, (applicationCounts.get(rule.id) ?? 1) - 1);
      }
      this.finishFeedback(token,rule,"errors","fulfill-failed");
      console.warn("FaultLab could not fulfill the mutated response", error);
      await continueResponse();
    }
  }

  private async clearPendingTimeouts(tabId?: number): Promise<void> {
    const pending = [...this.pendingTimeouts];
    this.pendingTimeouts.clear();
    await Promise.all(pending.map(([timeout, requestId]) => {
      clearTimeout(timeout);
      return tabId === undefined ? Promise.resolve() : this.continuePausedRequest(tabId, { requestId }, false);
    }));
  }

  private async continuePausedRequest(
    tabId: number,
    event: Pick<RequestPausedEvent, "requestId">,
    responseStage: boolean,
  ): Promise<void> {
    try {
      await chrome.debugger.sendCommand(
        { tabId },
        responseStage ? "Fetch.continueResponse" : "Fetch.continueRequest",
        { requestId: event.requestId },
      );
    } catch (error) {
      console.warn("FaultLab could not continue the paused request", error);
    }
  }

  private handleConsoleIssue(
    tabId: number,
    params: Record<string, unknown>,
  ): void {
    if (params.type !== "error") return;
    const args = Array.isArray(params.args) ? params.args : [];
    const message = args
      .map((argument) => {
        if (!argument || typeof argument !== "object") return "";
        const value = argument as { description?: unknown; value?: unknown };
        if (typeof value.description === "string") return value.description;
        return typeof value.value === "string" ? value.value : "";
      })
      .filter(Boolean)
      .join(" ");
    this.recordDetectedIssue(tabId, {
      type: "console",
      message: message || "Console error",
      source: this.stackSource(params.stackTrace),
    });
  }

  private handleRuntimeIssue(
    tabId: number,
    params: Record<string, unknown>,
  ): void {
    const details = (params.exceptionDetails ?? {}) as Record<string, unknown>;
    const exception = (details.exception ?? {}) as Record<string, unknown>;
    const message =
      (typeof details.text === "string" && details.text) ||
      (typeof exception.description === "string" && exception.description) ||
      "Runtime exception";
    this.recordDetectedIssue(tabId, {
      type: "runtime",
      message,
      source: typeof details.url === "string" ? details.url : undefined,
    });
  }

  private handleNetworkIssue(
    tabId: number,
    params: Record<string, unknown>,
  ): void {
    const errorText =
      typeof params.errorText === "string"
        ? params.errorText
        : "Unknown network error";
    const requestId =
      typeof params.requestId === "string" ? params.requestId : undefined;
    this.recordDetectedIssue(tabId, {
      type: "network",
      message: `Network request failed: ${errorText}`,
      source: requestId ? `request ${requestId}` : undefined,
    });
  }

  private stackSource(stackTrace: unknown): string | undefined {
    const trace = stackTrace as
      | { callFrames?: Array<{ url?: unknown }> }
      | undefined;
    const url = trace?.callFrames?.[0]?.url;
    return typeof url === "string" && url ? url : undefined;
  }

  private recordDetectedIssue(
    tabId: number,
    issue: Omit<DetectedIssue, "id" | "timestamp" | "tabId">,
  ): void {
    if (!this.monitoring || this.attachedTabId !== tabId) return;
    this.detectedIssues.push(
      this.withCorrelation({
        ...issue,
        id: `issue-${crypto.randomUUID()}`,
        timestamp: Date.now(),
        tabId,
      }),
    );
    if (this.detectedIssues.length > MAX_DETECTED_ISSUES) {
      this.detectedIssues.shift();
    }
  }

  private recordFaultInjection(
    tabId: number,
    event: RequestPausedEvent,
    rule: FaultRule,
    status?: number,
  ): void {
    if (!this.monitoring) return;
    this.faultInjections.push({
      id: `injection-${crypto.randomUUID()}`,
      timestamp: Date.now(),
      tabId,
      requestId: event.networkId ?? event.requestId,
      url: event.request.url,
      method: event.request.method.toUpperCase(),
      scenarioId: this.scenarioId,
      ruleId: rule.id,
      action: rule.action.type,
      ...(status === undefined ? {} : { status }),
    });
    if (this.faultInjections.length > MAX_DETECTED_ISSUES) {
      this.faultInjections.shift();
    }
  }

  private withCorrelation(issue: DetectedIssue): DetectedIssue {
    const explicit = issue.requestId
      ? this.faultInjections.find(
          (injection) => injection.requestId === issue.requestId,
        )
      : undefined;
    const issueOrigin = issue.url ? this.originOf(issue.url) : undefined;
    const related =
      explicit ??
      [...this.faultInjections].reverse().find((injection) => {
        const withinWindow =
          Math.abs(injection.timestamp - issue.timestamp) <= 10000;
        const sameOrigin =
          issueOrigin === undefined ||
          this.originOf(injection.url) === issueOrigin;
        return withinWindow && sameOrigin;
      });
    if (!related) return issue;
    return {
      ...issue,
      injectionId: related.id,
      scenarioId: related.scenarioId,
      ruleId: related.ruleId,
      requestId: issue.requestId ?? related.requestId,
    };
  }

  private originOf(value: string): string | undefined {
    try {
      return new URL(value).origin;
    } catch {
      return undefined;
    }
  }

  private hasRemainingApplications(rule: FaultRule): boolean {
    return (
      rule.maxApplications === undefined ||
      (this.applicationCounts.get(rule.id) ?? 0) < rule.maxApplications
    );
  }

  private recordApplication(rule: FaultRule): void {
    if (rule.maxApplications === undefined) return;
    this.applicationCounts.set(
      rule.id,
      (this.applicationCounts.get(rule.id) ?? 0) + 1,
    );
  }
}

function responseHeadersForBody(
  headers: ResponseHeader[] | undefined,
): ResponseHeader[] {
  const filtered = (headers ?? []).filter(
    ({ name }) =>
      !["content-encoding", "content-length", "transfer-encoding", "etag", "content-md5", "digest", "content-digest"].includes(
        name.toLowerCase(),
      ),
  );
  if (!filtered.some(({ name }) => name.toLowerCase() === "content-type")) {
    filtered.push({ name: "Content-Type", value: "application/json" });
  }
  return filtered;
}

function decodeBase64Utf8(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function normalizeEndpoint(value: string): string | undefined {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return value || undefined;
  }
}
