import {isResponseAction,normalizeHttpEndpoint,type FaultRule,type RequestMatcher} from "@faultlab/core";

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
