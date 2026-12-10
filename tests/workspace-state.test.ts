import {expect,it} from "vitest";
import {defaultScenarios,type RuntimeState} from "../packages/core/src/index";
import {NAV_ITEMS,VIEWS,workspaceStatus} from "../apps/extension/src/sidepanel/workspace-state";

it("[FL-005-01] derives independent session indicators and stable workspace navigation",()=>{
  const state:RuntimeState={
    enabled:false,activeScenarioId:null,scenarios:defaultScenarios,
    recorder:{active:false,tabId:null,requests:[],events:[]},
    errorMonitor:{active:false,tabId:null,issues:[],injections:[],notes:[]},
  };
  expect(new Set(NAV_ITEMS.map(i=>i.id))).toEqual(new Set(VIEWS));
  expect(NAV_ITEMS.map(i=>i.label)).toEqual(["Explorer","Overrides","Scenarios","Diagnostics"]);
  expect(workspaceStatus(state,true).injection).toBe("Loading FaultLab state");
  expect(workspaceStatus(state,false)).toEqual({injection:"Fault injection disabled",canStopScenario:false,capturing:false,monitoring:false});
  state.recorder.active=true;state.recorder.tabId=1;
  expect(workspaceStatus(state,false)).toMatchObject({capturing:true,monitoring:false,injection:"Fault injection disabled"});
  state.errorMonitor.active=true;state.errorMonitor.tabId=1;
  state.enabled=true;state.activeScenarioId="backend-down";
  expect(workspaceStatus(state,false)).toEqual({injection:"Active · Backend Down",canStopScenario:true,capturing:true,monitoring:true});
  state.enabled=false;state.activeScenarioId=null;
  expect(workspaceStatus(state,false)).toEqual({injection:"Fault injection disabled",canStopScenario:false,capturing:true,monitoring:true});
});
