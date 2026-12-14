import {readFileSync} from "node:fs";
import {expect,it} from "vitest";
import type {Scenario} from "../packages/core/src/index";
import {parseScenarioFile,serializeScenarioFile} from "../apps/extension/src/shared/scenario-file";

it("[FL-010-01] release versions agree and scenario formats 1–3 remain independently editable",()=>{
  for(const path of ["package.json","apps/extension/package.json","apps/extension/manifest.json","packages/core/package.json"]){
    expect(JSON.parse(readFileSync(path,"utf8")).version).toBe("0.3.0");
  }
  const first:Scenario={id:"source",name:"Legacy",description:"",builtIn:true,rules:[{id:"rule",name:"Rule",enabled:true,matcher:{urlIncludes:"/api"},action:{type:"error",status:503,probability:1}}]};
  const second=structuredClone(first);second.rules[0].matcher={urlEndpoint:"https://example.test/api"};
  const third=structuredClone(second);third.rules[0].action={type:"sequence",bodies:['{"state":"pending"}','{"state":"ready"}'],probability:1};
  for(const [index,scenario] of [first,second,third].entries()){
    const snapshot=structuredClone(scenario),serialized=serializeScenarioFile(scenario);
    expect(JSON.parse(serialized).version).toBe(index+1);
    const imported=parseScenarioFile(serialized,"custom-"+index);
    expect(imported).toEqual({...scenario,id:"custom-"+index,builtIn:false});
    imported.rules[0].name="Edited";
    expect(scenario).toEqual(snapshot);
  }
  expect(()=>parseScenarioFile(JSON.stringify({format:"faultlab-scenario",version:4,scenario:first}),"bad")).toThrow("supported");
  expect(()=>parseScenarioFile(JSON.stringify({format:"faultlab-scenario",version:1,scenario:{...first,unexpected:"x"}}),"bad")).toThrow("invalid settings");
  expect(()=>parseScenarioFile("{","bad")).toThrow(SyntaxError);
  expect(()=>parseScenarioFile("x".repeat(512*1024+1),"bad")).toThrow("512 KB");
});
