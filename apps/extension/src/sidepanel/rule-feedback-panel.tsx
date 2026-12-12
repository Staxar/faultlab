import React,{useEffect,useMemo,useState} from "react";
import type {Scenario,RuleFeedbackSnapshot,RuleFeedbackReason} from "@faultlab/core";
import {overlappingRules} from "../background/rule-feedback";
import {send} from "./runtime-client";
const labels:Record<RuleFeedbackReason,string>={unchanged:"Unchanged response",limit:"Application limit exhausted",shadowed:"Earlier matching rule selected",probability:"Probability skipped", "no-body":"No response body", "queue-full":"Sequence queue full", "invalid-json":"Invalid JSON", "body-too-large":"Response too large", "read-failed":"Body read failed", "fulfill-failed":"Response fulfillment failed", "command-failed":"Browser command failed"};
export function RuleFeedbackPanel({scenario}:{scenario:Scenario}){
  const [snapshot,setSnapshot]=useState<RuleFeedbackSnapshot>();
  const overlaps=useMemo(()=>overlappingRules(scenario.rules),[scenario.rules]);
  useEffect(()=>{
    let live=true,busy=false;
    const read=async()=>{if(busy)return;busy=true;try{const result=await send({type:"GET_RULE_FEEDBACK"});if(live)setSnapshot(result.ok&&result.feedback?.scenarioId===scenario.id?result.feedback:undefined);}catch{if(live)setSnapshot(undefined);}finally{busy=false;}};
    void read();const timer=window.setInterval(()=>void read(),750);
    return()=>{live=false;window.clearInterval(timer);};
  },[scenario.id]);
  const rows=snapshot?.scenarioId===scenario.id?snapshot.rules:[];
  return <section className="rule-feedback" aria-label="Rule feedback">
    <h3>Rule feedback</h3><p className="field-hint">Session only. Applied counts confirmed browser actions; throttle counts configuration, not requests.</p>
    {overlaps.length>0&&<p role="status" className="rule-warning">Potential overlap: {overlaps.length===20?"20+":overlaps.length} rule pairs. Earlier eligible rules win in the same interception stage.</p>}
    {!snapshot&&<p className="field-hint">Waiting for rule feedback…</p>}
    {rows.map(row=><article key={row.ruleId} className="feedback-rule" aria-label={"Feedback for "+(scenario.rules.find(r=>r.id===row.ruleId)?.name??row.ruleId)}>
      <strong>{scenario.rules.find(r=>r.id===row.ruleId)?.name??row.ruleId}</strong>
      <dl>{([["Matched",row.matched],["Applied",row.applied],["Skipped",row.skipped],["Errors",row.errors]] as const).map(([label,count])=><div key={label}><dt>{label}</dt><dd aria-label={label}>{count}</dd></div>)}</dl>
      {Object.entries(row.reasons).map(([reason,count])=><p className="field-hint" key={reason}>{labels[reason as RuleFeedbackReason]}: {count}</p>)}
      {row.lastAt!==undefined&&<p className="field-hint">Last activity: {new Date(row.lastAt).toLocaleTimeString()}</p>}
    </article>)}
  </section>;
}
