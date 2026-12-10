import type { RuntimeState } from "@faultlab/core";

export const VIEWS = ["Scenarios", "Data Overrides", "Network Recorder", "Error Observatory"] as const;
export type View = (typeof VIEWS)[number];
export const NAV_ITEMS: ReadonlyArray<{id:View;label:string;description:string}> = [
  {id:"Network Recorder",label:"Explorer",description:"Observe API traffic"},
  {id:"Data Overrides",label:"Overrides",description:"Modify API data"},
  {id:"Scenarios",label:"Scenarios",description:"Simulate failures"},
  {id:"Error Observatory",label:"Diagnostics",description:"Investigate errors"},
];

export function workspaceStatus(state: RuntimeState, loading: boolean) {
  const scenario=state.scenarios.find(s=>s.id===state.activeScenarioId);
  return {
    injection: loading ? "Loading FaultLab state" : !state.enabled ? "Fault injection disabled" : scenario ? `Active · ${scenario.name}` : "Fault injection enabled",
    canStopScenario: state.enabled && !!scenario,
    capturing: state.recorder.active,
    monitoring: state.errorMonitor.active,
  };
}
