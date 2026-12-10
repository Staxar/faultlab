import React,{useState} from "react";
import type {RecordedRequest} from "@faultlab/core";
import {defaultFilters,filterRequests,groupRequests,endpointOf,type ExplorerFilters,type StatusFilter} from "./explorer-model";

export function ExplorerRequests({requests,selectedId,onInspect,checked,onToggle}:{requests:RecordedRequest[];selectedId:string;onInspect:(id:string)=>void;checked:ReadonlySet<string>;onToggle:(id:string)=>void}){
  const [filters,setFilters]=useState<ExplorerFilters>(defaultFilters);
  const methods=[...new Set(requests.map(r=>r.method.toUpperCase()))].sort();
  const filtered=filterRequests(requests,filters);
  const groups=groupRequests(filtered);
  const set=<K extends keyof ExplorerFilters>(key:K,value:ExplorerFilters[K])=>setFilters(previous=>({...previous,[key]:value}));
  return <section className="explorer-requests" aria-label="API requests">
    <div className="explorer-filters">
      <label className="explorer-search">Search requests<input type="search" value={filters.query} placeholder="Endpoint or operation" onChange={e=>set("query",e.target.value)}/></label>
      <label>Method<select aria-label="Method" value={filters.method} onChange={e=>set("method",e.target.value)}><option value="all">All methods</option>{methods.map(method=><option key={method}>{method}</option>)}</select></label>
      <label>Status<select aria-label="Status" value={filters.status} onChange={e=>set("status",e.target.value as StatusFilter)}>{["all","2xx","3xx","4xx","5xx","unknown"].map(status=><option key={status} value={status}>{status==="all"?"All statuses":status==="unknown"?"No HTTP status":status}</option>)}</select></label>
      <label>Resource<select aria-label="Resource" value={filters.resource} onChange={e=>set("resource",e.target.value as ExplorerFilters["resource"])}><option value="all">All resources</option><option value="api">Fetch / XHR</option></select></label>
      <button type="button" className="secondary" onClick={()=>setFilters(defaultFilters)}>Reset filters</button>
    </div>
    <p className="field-hint">{filtered.length} of {requests.length} requests · {groups.length} groups</p>
    {filtered.length===0&&<p className="empty-state">No requests match these filters.</p>}
    <div className="recorded-list explorer-list">
      {groups.map(group=><div className="explorer-group" key={group.key}>
        <div className="explorer-group-heading"><span className="method-chip">{group.method}</span><div><b>{group.operation??group.endpoint}</b>{group.operation&&<small>{group.endpoint}</small>}</div><span className="request-count">{group.requests.length}</span></div>
        {group.requests.map((request,index)=><div className={"recorded-request explorer-instance"+(selectedId===request.id?" selected":"")} data-request-id={request.id} key={request.id}>
          <input type="checkbox" aria-label={"Select "+request.method+" "+(request.graphqlOperationName??endpointOf(request))+" request "+(index+1)} checked={checked.has(request.id)} onChange={()=>onToggle(request.id)}/>
          <button type="button" className="inspect-request" aria-pressed={selectedId===request.id} onClick={()=>onInspect(request.id)} aria-label={"Inspect request "+(index+1)+" "+(request.graphqlOperationName??endpointOf(request))}>
            <span>Request {index+1} · {request.resourceType??"request"}</span><span className={"http-status "+(request.status!==undefined&&request.status>=400?"http-error":"")}>{request.status??"—"}</span><span>{request.durationMs===undefined?"—":request.durationMs+" ms"}</span>
          </button>
        </div>)}
      </div>)}
    </div>
  </section>;
}
export function RequestDetails({request}:{request:RecordedRequest}){
  return <section aria-label="Request details" className="request-details">
    <h3>Request details</h3>
    <dl><dt>Endpoint</dt><dd>{endpointOf(request)}</dd><dt>Method</dt><dd>{request.method}</dd><dt>Operation</dt><dd>{request.graphqlOperationName??"—"}</dd><dt>Status</dt><dd>{request.status??"No HTTP status"}</dd><dt>Duration</dt><dd>{request.durationMs===undefined?"Not available":request.durationMs+" ms"}</dd><dt>Request ID</dt><dd>{request.id}</dd></dl>
  </section>;
}
