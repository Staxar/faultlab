import React,{useMemo,useRef,useState} from "react";
import {selectedJsonPointer,type RecordedRequest,type Scenario} from "@faultlab/core";
import {VisualOverrideEditor} from "./visual-override-editor";

type Node={id:string;tokens:string[];key:string;value:unknown;type:string;parent:string|null;depth:number;children:Node[]};
const LIMIT=4000;
function build(value:unknown){
  let count=0,truncated=false;
  function visit(value:unknown,tokens:string[],key:string,parent:string|null):Node{
    count++;
    const id=JSON.stringify(tokens),type=value===null?"null":Array.isArray(value)?"array":typeof value;
    const node:Node={id,tokens,key,value,type,parent,depth:tokens.length,children:[]};
    if(value!==null&&typeof value==="object"){
      for(const [k,v] of Object.entries(value)){
        if(count>=LIMIT){truncated=true;break;}
        node.children.push(visit(v,[...tokens,k],k,id));
      }
    }
    return node;
  }
  return {root:visit(value,[],"Response",null),truncated};
}
function preview(node:Node){
  if(node.type==="array")return "["+(node.value as unknown[]).length+" items]";
  if(node.type==="object")return "{"+Object.keys(node.value as object).length+" fields}";
  const text=JSON.stringify(node.value)??"";
  return text.length>180?text.slice(0,177)+"…":text;
}
export function JsonTree({body,request,onDraft}:{body:string;request?:RecordedRequest;onDraft:(scenario:Scenario)=>void}){
  const value:unknown=useMemo(()=>JSON.parse(body),[body]);
  const {root,truncated}=useMemo(()=>build(value),[value]);
  const [expanded,setExpanded]=useState<Set<string>>(()=>new Set([root.id]));
  const [selected,setSelected]=useState(root.id);
  const [query,setQuery]=useState("");
  const [wildcard,setWildcard]=useState(false);
  const [notice,setNotice]=useState("");
  const [editing,setEditing]=useState(false);
  const refs=useRef(new Map<string,HTMLButtonElement>());
  const all=useMemo(()=>{
    const result:Node[]=[];
    const visit=(n:Node)=>{result.push(n);n.children.forEach(visit);};
    visit(root);return result;
  },[root]);
  const byId=useMemo(()=>new Map(all.map(n=>[n.id,n])),[all]);
  const q=query.trim().toLowerCase();
  const matches=useMemo(()=>{
    if(!q)return null;
    const ids=new Set<string>();
    for(const node of all){
      if(!(node.key+" "+preview(node)+" "+node.tokens.join("/")).toLowerCase().includes(q))continue;
      let current:Node|undefined=node;
      while(current){ids.add(current.id);current=current.parent===null?undefined:byId.get(current.parent);}
    }
    return ids;
  },[all,byId,q]);
  const rows:Node[]=[];
  function visible(n:Node){
    if(matches&&!matches.has(n.id))return;
    rows.push(n);
    if(matches||expanded.has(n.id))n.children.forEach(visible);
  }
  visible(root);
  const chosen=byId.get(selected)??root;
  const exact=selectedJsonPointer(value,chosen.tokens);
  const generalized=selectedJsonPointer(value,chosen.tokens,true);
  const pointer=wildcard?generalized:exact;
  const focusId=rows.some(n=>n.id===selected)?selected:rows[0]?.id;
  function choose(n:Node,focus=false){setSelected(n.id);setWildcard(false);setNotice("");setEditing(false);if(focus)refs.current.get(n.id)?.focus();}
  function toggle(n:Node){setExpanded(old=>{const next=new Set(old);if(next.has(n.id))next.delete(n.id);else next.add(n.id);return next;});}
  function keydown(event:React.KeyboardEvent<HTMLButtonElement>,node:Node,index:number){
    let target:Node|undefined;
    switch(event.key){
      case "ArrowDown":target=rows[index+1];break;
      case "ArrowUp":target=rows[index-1];break;
      case "Home":target=rows[0];break;
      case "End":target=rows[rows.length-1];break;
      case "ArrowRight":
        if(node.children.length&&!matches&&!expanded.has(node.id))toggle(node);
        else if(rows[index+1]?.parent===node.id)target=rows[index+1];
        break;
      case "ArrowLeft":
        if(node.children.length&&!matches&&expanded.has(node.id))toggle(node);
        else if(node.parent!==null)target=byId.get(node.parent);
        break;
      case "Enter":case " ":choose(node);if(node.children.length&&!matches)toggle(node);break;
      default:return;
    }
    event.preventDefault();if(target)choose(target,true);
  }
  return <section className="json-tree-inspector" aria-label="JSON response inspector">
    <label>Search JSON<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setNotice("");}} placeholder="Find field or value"/></label>
    {truncated&&<p className="field-hint">Showing up to {LIMIT} nodes. Additional fields are omitted from this view.</p>}
    <div role="tree" aria-label="JSON response tree" className="json-tree">
      {rows.map((n,i)=><button type="button" role="treeitem" aria-level={n.depth+1} aria-selected={n.id===selected} aria-expanded={n.children.length?Boolean(matches||expanded.has(n.id)):undefined} tabIndex={n.id===focusId?0:-1} key={n.id} ref={el=>{if(el)refs.current.set(n.id,el);else refs.current.delete(n.id);}} className="json-tree-row" style={{paddingInlineStart:Math.min(n.depth,8)*12+5}} onClick={()=>{choose(n);if(n.children.length&&!matches)toggle(n);}} onKeyDown={e=>keydown(e,n,i)}>
        <span aria-hidden="true">{n.children.length?(matches||expanded.has(n.id)?"▾":"▸"):"·"}</span><span className="json-key">{n.key||'""'}</span><span className={"json-value json-"+n.type}>{preview(n)}</span><span className="json-type">{n.type}</span>
      </button>)}
      {!rows.length&&<p>No matching JSON fields.</p>}
    </div>
    <div className="json-selection">
      <strong>Selected JSON Pointer</strong>
      {pointer===null?<p role="status">This field has an ambiguous or unsafe override path.</p>:<code aria-label="Selected JSON Pointer">{pointer===""?"(root)":pointer}</code>}
      {exact!==null&&generalized!==null&&exact!==generalized&&<label className="wildcard-choice"><input type="checkbox" checked={wildcard} onChange={e=>{setWildcard(e.target.checked);setNotice("");setEditing(false);}}/> All matching array items</label>}
      <button type="button" className="secondary" disabled={pointer===null} onClick={async()=>{if(pointer===null)return;try{await navigator.clipboard.writeText(pointer);setNotice("Path copied");}catch{setNotice("Clipboard unavailable; select and copy the path manually.");}}}>Copy path</button>
      {request&&<button type="button" className="primary" disabled={pointer===null} onClick={()=>setEditing(v=>!v)}>{editing?"Cancel visual edit":"Modify selected field"}</button>}
      {notice&&<p role="status">{notice}</p>}
    </div>
    {editing&&request&&pointer!==null&&<VisualOverrideEditor key={chosen.id+":"+wildcard} request={request} body={body} tokens={chosen.tokens} wildcard={wildcard} value={chosen.value} onDraft={onDraft}/>}
    <details><summary>Raw JSON</summary><pre aria-label="Captured JSON response" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:"280px",overflow:"auto"}}>{body}</pre></details>
  </section>;
}
