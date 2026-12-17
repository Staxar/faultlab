import React from "react";
export function ObservedChoice({label,options,onChoose}:{label:string;options:readonly string[];onChoose:(value:string)=>void}){
  const values=[...new Set(options.filter(Boolean))];
  return <label className="observed-choice">{label}<select aria-label={label} value="" disabled={!values.length} onChange={event=>{if(event.target.value)onChoose(event.target.value);}}>
    <option value="">{values.length?"Select observed value…":"No observed values yet"}</option>
    {values.map(value=><option key={value} value={value}>{value}</option>)}
  </select></label>;
}
