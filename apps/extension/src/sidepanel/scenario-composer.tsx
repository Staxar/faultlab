import React, { useState } from "react";
import { composeScenario, duplicateScenario, MAX_SCENARIO_RULES, ruleSelectionKey, type RuleSelection, type Scenario, type FaultRule } from "@faultlab/core";
import { overlappingRules } from "../shared/rule-overlap";

export function ScenarioConflictWarning({rules}:{rules:readonly FaultRule[]}) {
  const overlaps = overlappingRules(rules);
  if (!overlaps.length) return null;
  const names = new Map(rules.map(rule => [rule.id, rule.name]));
  return <section className="composition-warning" aria-label="Potential rule conflicts">
    <strong>Potential rule conflicts</strong>
    <p>Earlier eligible rules win in the same interception stage. These are conservative warnings, not guaranteed conflicts.</p>
    <ul>{overlaps.map(([first,second]) => <li key={JSON.stringify([first,second])}>{names.get(first)} → {names.get(second)}</li>)}</ul>
    {overlaps.length===20 && <p>Showing up to 20 pairs.</p>}
  </section>;
}

export function ScenarioComposer({sources,onReview,onCancel}:{sources:readonly Scenario[];onReview:(scenario:Scenario)=>void;onCancel:()=>void}) {
  const [selected,setSelected] = useState<Set<string>>(new Set());
  const [error,setError] = useState("");
  const entries = sources.flatMap(source => source.rules.map(rule => {
    const selection: RuleSelection = {scenarioId:source.id,ruleId:rule.id};
    return {source,rule,selection,key:ruleSelectionKey(selection)};
  }));
  const ordered = entries.filter(entry => selected.has(entry.key));
  const previewRules = ordered.map(({rule,key})=>({...rule,id:key}));
  const newId = (kind:"scenario"|"rule") => (kind==="scenario"?"custom-":"rule-")+crypto.randomUUID();
  const review = (sourceId?:string) => {
    try {
      const draft = sourceId===undefined
        ? composeScenario(sources,ordered.map(entry=>entry.selection),newId)
        : duplicateScenario(sources,sourceId,newId);
      onReview(draft);
    } catch (reason) {
      setError(reason instanceof Error?reason.message:"Could not create independent scenario");
    }
  };
  const toggle = (keys:readonly string[], checked:boolean) => {
    setError("");
    setSelected(current => {
      const next = new Set(current);
      for (const key of keys) {
        if (checked && next.size < MAX_SCENARIO_RULES) next.add(key);
        else if (!checked) next.delete(key);
      }
      return next;
    });
  };
  return <div className="editor scenario-composer">
    <header className="editor-header">
      <h2 id="editor-title">Compose scenario</h2>
      <button className="close" type="button" aria-label="Close composer" onClick={onCancel}>×</button>
    </header>
    <p className="field-hint">Copy rules from saved scenarios, or duplicate an entire scenario. Your original scenarios and active session stay unchanged.</p>
    <p className="field-hint">Rules run in the displayed order: saved scenario order, then original rule order.</p>
    {sources.map(source => {
      const group = entries.filter(entry=>entry.source.id===source.id);
      const all = group.length>0&&group.every(entry=>selected.has(entry.key));
      const extra = group.filter(entry=>!selected.has(entry.key)).length;
      return <fieldset className="composer-source" key={source.id}>
        <legend>{source.name}</legend>
        <div className="composer-source-actions">
          <button type="button" className="secondary" aria-label={(all?"Deselect all from ":"Select all from ")+source.name}
            disabled={!all&&selected.size+extra>MAX_SCENARIO_RULES} onClick={()=>toggle(group.map(entry=>entry.key),!all)}>{all?"Deselect all":"Select all"}</button>
          <button type="button" className="secondary" aria-label={"Duplicate "+source.name}
            disabled={group.length>MAX_SCENARIO_RULES} onClick={()=>review(source.id)}>Duplicate</button>
        </div>
        {group.map(({rule,key})=><label className="composer-rule" key={key}>
          <input type="checkbox" aria-label={source.name+": "+rule.name} checked={selected.has(key)}
            disabled={!selected.has(key)&&selected.size>=MAX_SCENARIO_RULES} onChange={event=>toggle([key],event.target.checked)}/>
          <span>{rule.name}<small>{rule.action.type}{rule.enabled?"":" · Disabled"}</small></span>
        </label>)}
      </fieldset>;
    })}
    <section className="composition-order" aria-label="Selected rule order">
      <h3>Selected rules ({ordered.length}/{MAX_SCENARIO_RULES})</h3>
      {ordered.length===0?<p className="field-hint">Select rules to create a draft.</p>:<ol>{ordered.map(({source,rule,key})=><li key={key}>{source.name} · {rule.name}</li>)}</ol>}
    </section>
    <ScenarioConflictWarning rules={previewRules}/>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="editor-actions">
      <button className="secondary" type="button" onClick={onCancel}>Cancel</button>
      <button className="primary" type="button" disabled={!ordered.length} onClick={()=>review()}>Review composed scenario</button>
    </div>
  </div>;
}
