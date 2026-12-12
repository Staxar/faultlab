import {isResponseAction,matchesRule,type FaultRule,type RequestContext,type RuleFeedback,type RuleFeedbackReason,type RuleFeedbackSnapshot} from "@faultlab/core";

type Outcome="applied"|"skipped"|"errors";
export class RuleFeedbackStore {
  private rows=new Map<string,RuleFeedback>();
  reset(rules:readonly FaultRule[]=[]):void{
    this.rows=new Map(rules.slice(0,500).map(rule=>[rule.id,{ruleId:rule.id,matched:0,applied:0,skipped:0,errors:0,reasons:{}}]));
  }
  match(id:string):void{const row=this.rows.get(id);if(row){row.matched++;row.lastAt=Date.now();}}
  finish(id:string,outcome:Outcome,reason?:RuleFeedbackReason):void{
    const row=this.rows.get(id);if(!row)return;
    row[outcome]++;row.lastAt=Date.now();row.lastReason=reason;
    if(reason)row.reasons[reason]=(row.reasons[reason]??0)+1;
  }
  snapshot(scenarioId?:string):RuleFeedbackSnapshot{
    return {scenarioId:scenarioId??null,rules:scenarioId?[...this.rows.values()].map(row=>({...row,reasons:{...row.reasons}})):[]};
  }
  select(rules:readonly FaultRule[],context:RequestContext,responseStage:boolean,remaining:(rule:FaultRule)=>boolean):FaultRule|undefined{
    let selected:FaultRule|undefined;
    for(const rule of rules){
      if(rule.action.type==="throttle"||isResponseAction(rule.action)!==responseStage||!matchesRule(rule,context))continue;
      this.match(rule.id);
      if(!remaining(rule))this.finish(rule.id,"skipped","limit");
      else if(selected)this.finish(rule.id,"skipped","shadowed");
      else selected=rule;
    }
    return selected;
  }
}
