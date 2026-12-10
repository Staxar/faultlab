import React,{useEffect,useState} from "react";
import type {RecordedRequest,ResponseSample,RuntimeMessage} from "@faultlab/core";
type Reply={ok:boolean;error?:string;sample?:ResponseSample;sampleCaptureEnabled?:boolean};
const reasons:Record<Extract<ResponseSample,{state:"unavailable"}>["reason"],string>={
  disabled:"Response capture is off", "not-captured":"No sample (capture after opting in, or sample cleared/evicted)",
  "non-json":"Response is not JSON", "too-large":"Response exceeds the 256 KiB sample limit",
  "too-deep":"JSON is too deeply nested or contains unsupported numbers", "invalid-json":"Response contains invalid JSON",
  unreadable:"Response body unavailable from Chrome",redirect:"Redirect response not captured",busy:"Capture busy; sample skipped",
};
export function ResponseSamplesPanel({requests,send}:{requests:RecordedRequest[];send:(message:RuntimeMessage)=>Promise<Reply>}) {
  const [enabled,setEnabled]=useState(false);
  const [selected,setSelected]=useState("");
  const [sample,setSample]=useState<ResponseSample>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const candidates=requests.filter(r=>["fetch","xhr"].includes(r.resourceType??"")).slice(-100);
  const id=candidates.some(r=>r.id===selected)?selected:"";
  useEffect(()=>{
    let live=true,running=false;
    const read=async()=>{
      if(running)return;running=true;
      try{
        const reply=await send({type:"GET_SAMPLE_STATUS"});
        if(!live)return;
        if(!reply.ok)throw Error(reply.error??"Could not read capture status");
        setEnabled(reply.sampleCaptureEnabled===true);
        if(!reply.sampleCaptureEnabled||!id){setSample(undefined);return;}
        const response=await send({type:"GET_RESPONSE_SAMPLE",requestId:id});
        if(live)setSample(response.ok?response.sample:undefined);
      }catch{if(live){setSample(undefined);setEnabled(false);}}
      finally{running=false;}
    };
    void read();
    const timer=window.setInterval(()=>void read(),750);
    return()=>{live=false;window.clearInterval(timer);};
  },[id,send,busy]);
  const change=async(message:RuntimeMessage)=>{
    setBusy(true);setSample(undefined);setSelected("");setError("");
    try{const response=await send(message);if(!response.ok)throw Error(response.error??"Capture change failed");setEnabled(response.sampleCaptureEnabled===true);}
    catch{setError("Could not change response capture");}
    finally{setBusy(false);}
  };
  return <section aria-label="Response samples" className="response-samples">
    <h3>Response samples</h3>
    <p className="field-hint">Optional: capture JSON from this tab in memory only. Responses may contain sensitive data. Cleared on navigation, stop or clear; never included in automatic exports.</p>
    <button type="button" className="secondary" disabled={busy} onClick={()=>void change({type:"SET_SAMPLE_CAPTURE",enabled:!enabled})}>{enabled?"Disable response capture":"Enable response capture"}</button>
    {enabled&&<>
      <button type="button" className="secondary" disabled={busy} onClick={()=>void change({type:"CLEAR_RESPONSE_SAMPLES"})}>Clear response samples</button>
      <label>Inspect response
        <select aria-label="Inspect response" value={id} onChange={event=>{setSample(undefined);setSelected(event.target.value);}}>
          <option value="">Select a recorded API request</option>
          {candidates.map(r=><option key={r.id} value={r.id}>{r.method} {r.graphqlOperationName??r.url} · {r.status??"pending"} · {r.id.slice(-8)}</option>)}
        </select>
      </label>
      {id&&<div aria-live="polite">
        {!sample||sample.state==="pending"?<p>Waiting for response sample…</p>:sample.state==="unavailable"?<p>{reasons[sample.reason]}</p>:<pre aria-label="Captured JSON response" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:"280px",overflow:"auto"}}>{sample.body}</pre>}
      </div>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
