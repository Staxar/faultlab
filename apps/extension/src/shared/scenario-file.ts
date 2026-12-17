import type {Scenario} from "@faultlab/core";
import {isScenarioPayload} from "./scenario-contract";
export const MAX_SCENARIO_FILE_BYTES=512*1024;
const FORMAT="faultlab-scenario";
export function parseScenarioFile(text:string,id:string):Scenario{
  if(new TextEncoder().encode(text).byteLength>MAX_SCENARIO_FILE_BYTES)throw Error("Scenario files must be at most 512 KB");
  const payload=JSON.parse(text) as {format?:unknown;version?:unknown;scenario?:unknown}|null;
  if(payload?.format!==FORMAT||![1,2,3].some(version=>version===payload.version))throw Error("Choose a supported FaultLab scenario file");
  if(!isScenarioPayload(payload.scenario))throw Error("The scenario file contains invalid settings");
  const {name,description,rules}=payload.scenario;
  return {id,name,description,rules,builtIn:false};
}
export function serializeScenarioFile(scenario:Scenario):string{
  const version=scenario.rules.some(r=>r.action.type==="sequence")?3:scenario.rules.some(r=>r.matcher.urlEndpoint!==undefined)?2:1;
  return JSON.stringify({format:FORMAT,version,scenario},null,2);
}
