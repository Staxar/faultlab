import { getGraphqlOperationName,normalizeHttpEndpoint,type RequestContext } from "@faultlab/core";

type Observation={requestId?:unknown;type?:unknown;request?:{url?:unknown;method?:unknown;postData?:unknown}};
type Paused={networkId?:string;resourceType?:string;request:{url:string;method:string;postData?:string}};
type Metadata={endpoint:string;method:string;resourceType?:string;graphqlOperationName?:string};
function operation(post:unknown):string|undefined{
  if(typeof post!=="string"||post.length>16384)return undefined;
  const name=getGraphqlOperationName(post);
  return name&&/^[_A-Za-z][_0-9A-Za-z]{0,99}$/.test(name)?name:undefined;
}

// Network and Fetch can report different resource classifications. The
// Network-domain classification is also the source of the Recorder's matcher.
export class RequestMetadata {
  private entries=new Map<string,Metadata>();
  constructor(private readonly capacity=500){}
  observe(event:Observation):void{
    if(typeof event.requestId!=="string"||event.requestId.length>100)return;
    const id=event.requestId;
    // Replace even on redirects to an unsupported target; never reuse old metadata.
    this.entries.delete(id);
    const req=event.request;
    if(!req||typeof req.url!=="string"||req.url.length>4000||typeof req.method!=="string"||req.method.length>20)return;
    const endpoint=normalizeHttpEndpoint(req.url);
    if(!endpoint)return;
    this.entries.set(id,{endpoint,method:req.method.toUpperCase(),
      resourceType:typeof event.type==="string"&&event.type.length<=20?event.type.toLowerCase():undefined,
      graphqlOperationName:operation(req.postData)});
    while(this.entries.size>this.capacity)this.entries.delete(this.entries.keys().next().value!);
  }
  finish(id:unknown):void{if(typeof id==="string")this.entries.delete(id);}
  clear():void{this.entries.clear();}
  resolve(event:Paused):RequestContext{
    const candidate=event.networkId?this.entries.get(event.networkId):undefined;
    const metadata=candidate&&candidate.endpoint===normalizeHttpEndpoint(event.request.url)&&candidate.method===event.request.method.toUpperCase()?candidate:undefined;
    const direct=operation(event.request.postData);
    return {url:event.request.url,method:event.request.method,
      resourceType:metadata?.resourceType??event.resourceType?.toLowerCase(),
      graphqlOperationName:direct??(event.request.postData===undefined?metadata?.graphqlOperationName:undefined)};
  }
}
