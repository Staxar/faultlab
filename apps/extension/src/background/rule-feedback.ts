import {isResponseAction,matchesRule,normalizeHttpEndpoint,type FaultRule,type RequestContext,type RuleFeedback,type RuleFeedbackReason,type RuleFeedbackSnapshot,type RequestMatcher} from "@faultlab/core";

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
function intersects(a:string[]|undefined,b:string[]|undefined,caseInsensitive=false):boolean{
  return !a?.length||!b?.length||a.some(x=>b.some(y=>caseInsensitive?x.toUpperCase()===y.toUpperCase():x===y));
}
function mayOverlap(a:RequestMatcher,b:RequestMatcher):boolean{
  if(a.graphqlOperationName&&b.graphqlOperationName&&a.graphqlOperationName!==b.graphqlOperationName)return false;
  if(!intersects(a.methods,b.methods,true)||!intersects(a.resourceTypes,b.resourceTypes))return false;
  const left=a.urlEndpoint&&normalizeHttpEndpoint(a.urlEndpoint),right=b.urlEndpoint&&normalizeHttpEndpoint(b.urlEndpoint);
  if(left&&right&&left!==right)return false;
  // A substring can occur in a query or fragment even if it is absent from the endpoint.
  // Conservative warning, not a proof of overlap.
  return true;
}
export function overlappingRules(rules:readonly FaultRule[]):[string,string][]{
  const result:[string,string][]=[];
  for(let i=0;i<rules.length;i++)for(let j=i+1;j<rules.length;j++){
    const a=rules[i],b=rules[j];
    if(!a.enabled||!b.enabled)continue;
    if(a.action.type==="throttle"||b.action.type==="throttle"){
      if(a.action.type!==b.action.type)continue;
    }else if(isResponseAction(a.action)!==isResponseAction(b.action)||!mayOverlap(a.matcher,b.matcher))continue;
    result.push([a.id,b.id]);
    if(result.length>=20)return result;
  }
  return result;
}
