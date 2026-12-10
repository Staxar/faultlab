import { describe, expect, it } from "vitest";
import { defaultScenarios } from "../packages/core/src/index";
import { lintSource } from "../scripts/validation/lint.mjs";
import { isRuntimeMessage } from "../apps/extension/src/shared/messages";
import { isScenarioPayload } from "../apps/extension/src/shared/scenario-contract";
import { normalizeRuntimeState } from "../apps/extension/src/background/persisted-state";

describe("delivery quality contracts", () => {
  it("[FL-001-01] lint rejects unsafe constructs and allows compliant code", () => {
    expect(lintSource("fixture.ts", "debugger; eval('x'); new Function('x');")).toEqual([
      expect.stringContaining("no-debugger"), expect.stringContaining("no-dynamic-code"), expect.stringContaining("no-dynamic-code"),
    ]);
    expect(lintSource("fixture.ts", "// @ts-ignore\nconst x = 1;")).toEqual([expect.stringContaining("no-typecheck-suppression")]);
    expect(lintSource("fixture.ts", "const value: string = 'debugger; eval(x)';\nexport {value};")).toEqual([]);
  });

  it("[FL-001-02] rejects untrusted messages and restores only valid legacy persisted records", () => {
    const legacy = { ...structuredClone(defaultScenarios[0]), id: "legacy-custom", builtIn: false };
    const bad = [
      null, [], { type: "UNKNOWN" }, { type: "SET_ENABLED", enabled: "yes" },
      { type: "ACTIVATE_SCENARIO", scenarioId: "x".repeat(201) },
      { type: "GET_STATE", responseBody: "unexpected" },
      { type: "CREATE_SCENARIO", scenario: { ...legacy, rules: Array.from({length:501},(_,index)=>({...legacy.rules[0],id:`rule-${index}`})) } },
      { type: "CREATE_SCENARIO", scenario: { ...legacy, rules: [{ ...legacy.rules[0], action: { type: "error", status: 500, probability: "1" } }] } },
      { type: "CREATE_SCENARIO", scenario: { ...legacy, rules: [{ ...legacy.rules[0], matcher: [] }] } },
      { type: "CREATE_SCENARIO", scenario: { ...legacy, rules: [{ ...legacy.rules[0], action: { ...legacy.rules[0].action, responseBody: "raw" } }] } },
      { type: "REPORT_ISSUE", issue: { id: "x", timestamp: 1, type: "runtime", message: "x".repeat(2001) } },
      { type: "RECORD_EVENT", event: { id: "e", timestamp: 1, type: "navigation", url: "x", formValue: "private" } },
      { type: "CREATE_NOTE", body: "x", screenshotDataUrl: "data:image/png;base64,"+"x".repeat(800001) },
    ];
    for (const input of bad) expect(isRuntimeMessage(input), JSON.stringify(input).slice(0,100)).toBe(false);
    expect(isRuntimeMessage({type:"CREATE_SCENARIO", scenario:legacy})).toBe(true);
    expect(isScenarioPayload(legacy)).toBe(true);
    expect(normalizeRuntimeState([])).toBeNull();
    const many = {...legacy, id:"many-rules", rules:Array.from({length:501},(_,index)=>({...legacy.rules[0],id:`rule-${index}`}))};
    expect(isScenarioPayload(many)).toBe(false);
    expect(normalizeRuntimeState({scenarios:[many]})?.scenarios.find(s=>s.id==="many-rules")).toEqual(many);
    expect(isScenarioPayload({...many,rules:many.rules.slice(0,500)})).toBe(true);
    const { builtIn: _old, ...withoutBuiltIn } = legacy;
    const malformed = { ...legacy, id:"invalid", rules:[{...legacy.rules[0], action:{type:"unknown",probability:1}}] };
    const restored = normalizeRuntimeState({
      enabled:true, activeScenarioId:"invalid", scenarios:[withoutBuiltIn, malformed, legacy],
      recorder:{active:true,tabId:-1,requests:[{id:"r",url:"http://example.test/",method:"GET",body:"sentinel"},{id:"bad",url:"x".repeat(4001),method:"GET"}]},
      errorMonitor:{active:true,tabId:NaN,issues:[{id:"bad-type",timestamp:1,tabId:2,type:{toString:0},message:"bad"}],injections:[{id:"i",timestamp:1,tabId:2,url:"http://example.test/",method:"GET",ruleId:"rule",action:"error",responseBody:"sentinel"}]},
    });
    expect(restored).not.toBeNull();
    expect(restored?.enabled).toBe(false);
    expect(restored?.activeScenarioId).toBeNull();
    expect(restored?.scenarios.filter(x=>x.id==="legacy-custom")).toEqual([legacy]);
    expect(restored?.scenarios.some(x=>x.id==="invalid")).toBe(false);
    expect(restored?.scenarios.filter(x=>x.builtIn)).toEqual(defaultScenarios);
    expect(restored?.recorder.active).toBe(false);
    expect(restored?.errorMonitor.active).toBe(false);
    expect(restored?.recorder.requests).toHaveLength(1);
    expect(restored?.errorMonitor.injections).toHaveLength(1);
    expect(restored?.errorMonitor.issues).toEqual([]);
    expect(JSON.stringify(restored)).not.toContain("sentinel");
  });
});
