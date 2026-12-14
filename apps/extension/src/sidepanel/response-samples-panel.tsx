import React,{useEffect,useState} from "react";
import {JsonTree} from "./json-tree";
import type {RecordedRequest,ResponseSample,RuntimeMessage,Scenario} from "@faultlab/core";
type Reply={ok:boolean;error?:string;sample?:ResponseSample;sampleCaptureEnabled?:boolean};
const reasons:Record<Extract<ResponseSample,{state:"unavailable"}>["reason"],string>={
  disabled:"Response capture is off", "not-captured":"No sample (capture after opting in, or sample cleared/evicted)",
  "non-json":"Response is not JSON", "too-large":"Response exceeds the 256 KiB sample limit",
  "too-deep":"JSON is too deeply nested or contains unsupported numbers", "invalid-json":"Response contains invalid JSON",
  unreadable:"Response body unavailable from Chrome",redirect:"Redirect response not captured",busy:"Capture busy; sample skipped",
};
export function ResponseSamplesPanel({request,send,onDraft}:{request?:RecordedRequest;send:(message:RuntimeMessage)=>Promise<Reply>;onDraft:(scenario:Scenario)=>void}) {
  const [enabled,setEnabled]=useState(false);
  const [result,setResult]=useState<{id:string;sample:ResponseSample}>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const id=request&&["fetch","xhr"].includes(request.resourceType??"")?request.id:"";
  const sample=result?.id===id?result.sample:undefined;
  useEffect(()=>{
    let live=true,running=false;
    if(busy)return;
    setResult(undefined);
    const read=async()=>{
      if(running)return;running=true;
      try{
        const reply=await send({type:"GET_SAMPLE_STATUS"});
        if(!live)return;
        if(!reply.ok)throw Error(reply.error??"Could not read capture status");
        setEnabled(reply.sampleCaptureEnabled===true);
        if(!reply.sampleCaptureEnabled||!id){setResult(undefined);return;}
        const response=await send({type:"GET_RESPONSE_SAMPLE",requestId:id});
        if(live)setResult(response.ok&&response.sample?{id,sample:response.sample}:undefined);
      }catch{if(live){setResult(undefined);setEnabled(false);}}
      finally{running=false;}
    };
    void read();
    const timer=window.setInterval(()=>void read(),750);
    return()=>{live=false;window.clearInterval(timer);};
  },[id,send,busy]);
  const change=async(message:RuntimeMessage)=>{
    setBusy(true);setResult(undefined);setError("");
    try{const response=await send(message);if(!response.ok)throw Error(response.error??"Capture change failed");setEnabled(response.sampleCaptureEnabled===true);}
    catch{setError("Could not change response capture");}
    finally{setBusy(false);}
  };
  return <section aria-label="Response samples" className="response-samples">
    <h3>Response samples</h3>
    <p className="field-hint">Off by default. Enable response capture, then repeat an API request in the selected tab. JSON stays in memory only. Responses may contain sensitive data. Cleared on navigation, stop or clear; never included in automatic exports.</p>
    <button type="button" className="secondary" disabled={busy} onClick={()=>void change({type:"SET_SAMPLE_CAPTURE",enabled:!enabled})}>{enabled?"Disable response capture":"Enable response capture"}</button>
    {enabled&&<>
      <button type="button" className="secondary" disabled={busy} onClick={()=>void change({type:"CLEAR_RESPONSE_SAMPLES"})}>Clear response samples</button>
      {!id&&<p className="field-hint">Select a Fetch / XHR request above to inspect its captured JSON.</p>}
      {id&&<div aria-live="polite">
        {!sample||sample.state==="pending"?<p>Waiting for response sample…</p>:sample.state==="unavailable"?<p>{reasons[sample.reason]}</p>:<JsonTree key={id+":"+sample.body} body={sample.body} request={request} onDraft={onDraft}/>}
      </div>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
