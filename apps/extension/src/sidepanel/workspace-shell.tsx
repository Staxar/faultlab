import React from "react";
import manifest from "../../manifest.json";
import type { RuntimeMessage, RuntimeState } from "@faultlab/core";
import { NAV_ITEMS, workspaceStatus, type View } from "./workspace-state";

const paths: Record<View,React.ReactNode> = {
  "Network Recorder":<><circle cx="12" cy="12" r="8"/><path d="M12 12 20 4M12 8v4h4"/><circle cx="7" cy="14" r=".7"/></>,
  "Data Overrides":<><path d="M8 3H6a2 2 0 0 0-2 2v3c0 2-1 4-2 4 1 0 2 2 2 4v3a2 2 0 0 0 2 2h2M16 3h2a2 2 0 0 1 2 2v3c0 2 1 4 2 4-1 0-2 2-2 4v3a2 2 0 0 1-2 2h-2"/><path d="m9 12 2 2 4-4"/></>,
  "Scenarios":<><path d="M9 3h6M10 3v7l-6 9a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3M7 15h10"/></>,
  "Error Observatory":<path d="M2 12h5l3-7 4 14 3-7h5"/>,
};
export function WorkspaceShell({state,loading,view,onView,onAction}:{state:RuntimeState;loading:boolean;view:View;onView:(view:View)=>void;onAction:(message:RuntimeMessage)=>void}){
  const status=workspaceStatus(state,loading);
  return <div className="workspace-shell">
    <header className="app-header">
      <div className="workspace-brand"><span className="brand-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">{paths.Scenarios}</svg></span><div><h1>FaultLab</h1><p>Developer workspace · <span aria-label="Build version">v{manifest.version}</span></p></div></div>
      <button className={state.enabled?"power on":"power"} type="button" aria-label="Enable interception" aria-pressed={state.enabled} disabled={loading} onClick={()=>onAction({type:"SET_ENABLED",enabled:!state.enabled})}>{state.enabled?"On":"Off"}</button>
    </header>
    <div className="session-strip" aria-label="Session controls">
      <div className="status">
        <div role="status" className="status-message"><i className={state.enabled?"dot active":"dot"} aria-hidden="true"/><span>{status.injection}</span></div>
        {status.canStopScenario&&<button className="secondary" type="button" onClick={()=>onAction({type:"DEACTIVATE_SCENARIO"})}>Stop scenario</button>}
      </div>
      <div className="session-modes">
        <div className="session-mode" aria-label={status.capturing?"Capture on":"Capture off"}><i className={status.capturing?"dot capture-active":"dot"} aria-hidden="true"/><span>Capture {status.capturing?"on":"off"}</span></div>
        <div className="session-mode" aria-label={status.monitoring?"Monitoring on":"Monitoring off"}><i className={status.monitoring?"dot capture-active":"dot"} aria-hidden="true"/><span>Monitoring {status.monitoring?"on":"off"}</span></div>
      </div>
    </div>
    <nav className="views" aria-label="FaultLab tools">
      {NAV_ITEMS.map(item=><button key={item.id} type="button" aria-current={view===item.id?"page":undefined} onClick={()=>onView(item.id)} title={item.description}>
        <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none">{paths[item.id]}</svg><span>{item.label}</span>
      </button>)}
    </nav>
  </div>;
}
