import React,{useState} from "react";
import type {RecordedRequest,Scenario} from "@faultlab/core";
import {visualDraft,type VisualOperation,type InputType} from "./visual-override-model";

export function VisualOverrideEditor({request,body,tokens,wildcard,value,onDraft}:{request:RecordedRequest;body:string;tokens:string[];wildcard:boolean;value:unknown;onDraft:(scenario:Scenario)=>void}){
  const [operation,setOperation]=useState<VisualOperation>("replace");
  const [inputType,setInputType]=useState<InputType>(typeof value==="string"?"string":typeof value==="number"?"number":typeof value==="boolean"?"boolean":"json");
  const [input,setInput]=useState("");
  const [field,setField]=useState("");
  const [error,setError]=useState("");
  const [review,setReview]=useState<ReturnType<typeof visualDraft>>();
  const reset=()=>{setReview(undefined);setError("");};
  const needsValue=operation!=="remove"&&operation!=="null";
  const object=value!==null&&typeof value==="object"&&!Array.isArray(value);
  return <section className="visual-override" aria-label="Visual override editor">
    <h3>Create visual override</h3>
    <p className="field-hint">Matcher and path come from the selected request. Only the authored replacement and matcher will be saved. Rules apply to matching future requests, not just this instance.</p>
    <label>Operation<select aria-label="Visual operation" value={operation} onChange={e=>{setOperation(e.target.value as VisualOperation);reset();}}>
      <option value="replace">{tokens.length?"Replace value":"Replace whole response"}</option>
      {tokens.length>0&&<option value="remove">Remove field or item</option>}
      <option value="null">Set null</option>
      {object&&<option value="add">Add property</option>}
      {Array.isArray(value)&&<option value="append">Append array item</option>}
    </select></label>
    {operation==="add"&&<label>New property name<input value={field} onChange={e=>{setField(e.target.value);reset();}}/></label>}
    {needsValue&&<>
      <label>Value type<select aria-label="Visual value type" value={inputType} onChange={e=>{setInputType(e.target.value as InputType);setInput("");reset();}}>
        <option value="string">String</option><option value="number">Number</option><option value="boolean">Boolean</option><option value="json">JSON (object, array, null)</option>
      </select></label>
      {inputType==="boolean"?<label>Replacement value<select aria-label="Replacement value" value={input} onChange={e=>{setInput(e.target.value);reset();}}><option value="">Choose…</option><option value="true">true</option><option value="false">false</option></select></label>:<label>Replacement value<textarea aria-label="Replacement value" value={input} maxLength={16384} rows={3} onChange={e=>{setInput(e.target.value);reset();}} placeholder={inputType==="string"?"Enter text":inputType==="number"?"0":"Enter JSON"}/></label>}
    </>}
    {error&&<p role="alert">{error}</p>}
    <button type="button" className="secondary" onClick={()=>{try{setReview(visualDraft(request,body,tokens,wildcard,operation,inputType,input,field,"custom-"+crypto.randomUUID()));setError("");}catch(e){setReview(undefined);setError(e instanceof Error?e.message:"Invalid replacement");}}}>Preview change</button>
    {review&&<><p role="status">{review.preview.matches[0]} matching fields · {review.pointer||"(root)"}</p>
      <div className="visual-preview"><div><strong>Before</strong><pre aria-label="Original response">{body}</pre></div><div><strong>After</strong><pre aria-label="Modified response">{review.preview.body}</pre></div></div>
      <button type="button" className="primary" onClick={()=>onDraft(review.scenario)}>Review and save override</button>
    </>}
  </section>;
}
