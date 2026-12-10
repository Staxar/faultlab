import {normalizeHttpEndpoint,type RecordedRequest} from "@faultlab/core";

export type StatusFilter = "all" | "2xx" | "3xx" | "4xx" | "5xx" | "unknown";
export type ExplorerFilters = {query:string;method:string;status:StatusFilter;resource:"all"|"api"};
export const defaultFilters:ExplorerFilters={query:"",method:"all",status:"all",resource:"all"};
export const isApiRequest=(r:RecordedRequest)=>r.resourceType==="fetch"||r.resourceType==="xhr";
export function endpointOf(r:RecordedRequest):string {return normalizeHttpEndpoint(r.url)??r.url;}
export function groupKey(r:RecordedRequest):string {return JSON.stringify([r.method.toUpperCase(),endpointOf(r),r.graphqlOperationName??null]);}
export function filterRequests(requests:RecordedRequest[],filters:ExplorerFilters):RecordedRequest[]{
  const query=filters.query.trim().toLowerCase();
  return requests.filter(r=>{
    const method=r.method.toUpperCase();
    const status=r.status===undefined?"unknown":Math.floor(r.status/100)+"xx";
    return (filters.resource==="all"||isApiRequest(r))&&(filters.method==="all"||method===filters.method)&&
      (filters.status==="all"||status===filters.status)&&(!query||
      [method,endpointOf(r),r.graphqlOperationName,r.resourceType,String(r.status??"")].some(v=>v?.toLowerCase().includes(query)));
  });
}
export type RequestGroup={key:string;endpoint:string;method:string;operation?:string;requests:RecordedRequest[]};
export function groupRequests(requests:RecordedRequest[]):RequestGroup[]{
  const groups=new Map<string,RequestGroup>();
  for(const request of requests){
    const key=groupKey(request);
    let group=groups.get(key);
    if(!group){
      group={key,endpoint:endpointOf(request),method:request.method.toUpperCase(),operation:request.graphqlOperationName,requests:[]};
      groups.set(key,group);
    }
    group.requests.push(request);
  }
  return [...groups.values()];
}
