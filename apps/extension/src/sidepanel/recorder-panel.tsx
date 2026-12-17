import React,{useState} from "react";
import type { RuntimeState, RecordedEvent, RecordedRequest, Scenario } from "@faultlab/core";
import { ResponseSamplesPanel } from "./response-samples-panel";
import { send } from "./runtime-client";
import { ExplorerRequests,RequestDetails } from "./explorer-requests";

function describeRecordedEvent(event: RecordedEvent): string {
  if (event.type === "navigation") return `Navigated to ${event.url}`;
  return `${event.action === "click" ? "Clicked" : "Changed"} ${event.target}`;
}

export function RecorderPanel({recorder,visible,loading,selectedRecordings,hasSelectedApiRequests,startRecording,stopRecording,clearRecording,toggleRecordingSelection,createFromRecording,openOverrideFromRecording,onVisualDraft}:{recorder:RuntimeState["recorder"];visible:boolean;loading:boolean;selectedRecordings:ReadonlySet<string>;hasSelectedApiRequests:boolean;startRecording:()=>void;stopRecording:()=>void;clearRecording:()=>void;toggleRecordingSelection:(id:string)=>void;createFromRecording:()=>void;openOverrideFromRecording:()=>void;onVisualDraft:(scenario:Scenario)=>void}){
  const [selectedId,setSelectedId]=useState("");
  const selected=recorder.requests.find(request=>request.id===selectedId);
  return (<section className="recorder-panel" hidden={!visible}>
        <div className="section-heading">
          <h2>API Explorer</h2>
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
            onClick={() => {setSelectedId("");void clearRecording();}}
          >
            Clear
          </button>
        </div>
        {recorder.requests.length === 0 && (
          <div><p className="empty-state">Start recording and exercise your app to collect requests from the selected tab.</p><p className="explorer-onboarding">To change an actual response: start recording, enable optional response capture, repeat an API request, inspect a field and choose Modify selected field. Recording alone does not inject faults.</p></div>
        )}
        {recorder.requests.length > 0 && (
          <>
            <ExplorerRequests requests={recorder.requests} selectedId={selected?.id??""} onInspect={setSelectedId} checked={selectedRecordings} onToggle={toggleRecordingSelection}/>
            <p className="field-hint">{selectedRecordings.size} selected for scenario or override creation</p>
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
        {selected&&<RequestDetails request={selected}/>}
        {visible&&recorder.active&&<ResponseSamplesPanel request={selected} send={send} onDraft={onVisualDraft}/>}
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
