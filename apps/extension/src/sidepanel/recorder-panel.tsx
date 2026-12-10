import React from "react";
import type { RuntimeState, RecordedEvent, RecordedRequest } from "@faultlab/core";
import { ResponseSamplesPanel } from "./response-samples-panel";
import { send } from "./runtime-client";

function describeRecordedEvent(event: RecordedEvent): string {
  if (event.type === "navigation") return `Navigated to ${event.url}`;
  return `${event.action === "click" ? "Clicked" : "Changed"} ${event.target}`;
}

export function RecorderPanel({recorder,visible,loading,selectedRecordings,hasSelectedApiRequests,startRecording,stopRecording,clearRecording,toggleRecordingSelection,createFromRecording,openOverrideFromRecording}:{recorder:RuntimeState["recorder"];visible:boolean;loading:boolean;selectedRecordings:ReadonlySet<string>;hasSelectedApiRequests:boolean;startRecording:()=>void;stopRecording:()=>void;clearRecording:()=>void;toggleRecordingSelection:(id:string)=>void;createFromRecording:()=>void;openOverrideFromRecording:()=>void}){
  return (<section className="recorder-panel" hidden={!visible}>
        <div className="section-heading">
          <h2>Network Recorder</h2>
          <span
            className={recorder.active ? "recording-dot" : "field-hint"}
          >
            {recorder.active
              ? "Recording"
              : `${recorder.requests.length} observed`}
          </span>
        </div>
        <div className="recorder-actions">
          {recorder.active ? (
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
            disabled={loading || recorder.requests.length === 0}
            type="button"
            onClick={() => void clearRecording()}
          >
            Clear
          </button>
        </div>
        {visible && recorder.active && <ResponseSamplesPanel requests={recorder.requests} send={send}/>}
        {recorder.requests.length === 0 && (
          <p className="empty-state">Start recording and exercise your app to collect requests from the selected tab.</p>
        )}
        {recorder.requests.length > 0 && (
          <>
            <div className="recorded-list">
              {recorder.requests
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
              disabled={loading || !hasSelectedApiRequests}
              type="button"
              onClick={openOverrideFromRecording}
            >
              Create data override from selected API requests
            </button>
          </>
        )}
        {recorder.events.length > 0 && (
          <div className="recorded-events">
            <span className="field-hint">Journey timeline</span>
            {recorder.events.slice(-20).map((event) => (
              <div className="recorded-event" key={event.id}>
                <time>{new Date(event.timestamp).toLocaleTimeString()}</time>
                <span>{describeRecordedEvent(event)}</span>
              </div>
            ))}
          </div>
        )}
      </section>);
}
