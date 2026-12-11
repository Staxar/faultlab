import {normalizeHttpEndpoint,parseOverrideJson,previewJsonMutations,selectedJsonPointer,validateScenario,type JsonMutation,type RecordedRequest,type Scenario} from "@faultlab/core";

export type VisualOperation="replace"|"remove"|"null"|"add"|"append";
export type InputType="string"|"number"|"boolean"|"json";
export function visualDraft(request:RecordedRequest,body:string,tokens:readonly string[],wildcard:boolean,operation:VisualOperation,inputType:InputType,input:string,field:string,id:string){
  const root:unknown=JSON.parse(body);
  let pointer=selectedJsonPointer(root,tokens,wildcard);
  if(pointer===null)throw Error("Unsafe or ambiguous field path");
  let value:unknown=root;
  for(const token of tokens)value=(value as Record<string,unknown>)[token];
  if(operation==="add"){
    if(value===null||typeof value!=="object"||Array.isArray(value))throw Error("Select an object to add a field");
    if(!field||["*","__proto__","constructor","prototype"].includes(field)||Object.hasOwn(value,field))throw Error("Enter a new, safe property name");
    pointer+="/"+field.replace(/~/g,"~0").replace(/\//g,"~1");
  }
  if(operation==="append"){
    if(!Array.isArray(value))throw Error("Select an array to append an item");
    pointer+="/-";
  }
  let mutation:JsonMutation;
  if(operation==="remove"){
    if(pointer==="")throw Error("Replace the root instead of removing it");
    mutation={op:"remove",path:pointer};
  }else if(operation==="null")mutation={op:"nullify",path:pointer};
  else{
    let json=input;
    if(inputType==="string")json=JSON.stringify(input);
    if(inputType==="number"){
      if(!input.trim())throw Error("Enter a number");
      const parsed=parseOverrideJson(input);
      if(typeof parsed!=="number")throw Error("Enter a valid JSON number");
    }
    if(inputType==="boolean"&&input!=="true"&&input!=="false")throw Error("Select true or false");
    parseOverrideJson(json);
    mutation={op:"set",path:pointer,json};
  }
  const endpoint=normalizeHttpEndpoint(request.url);
  if(!endpoint||!["fetch","xhr"].includes(request.resourceType??""))throw Error("Select a supported API request");
  const scenario:Scenario={id,name:"Visual data override",description:"Created from a selected API response field.",builtIn:false,rules:[{
    id:"visual-rule-1",name:"Response override",enabled:true,
    matcher:{urlEndpoint:endpoint,methods:[request.method.toUpperCase()],resourceTypes:[request.resourceType!],...(request.graphqlOperationName?{graphqlOperationName:request.graphqlOperationName}:{})},
    action:{type:"mutate",probability:1,mutations:[mutation]}
  }]};
  const error=validateScenario(scenario);if(error)throw Error(error);
  const preview=previewJsonMutations(body,[mutation]);
  if(!preview.matches[0]||preview.body===body)throw Error("No changed response for this sample");
  return {scenario,preview,pointer};
}
