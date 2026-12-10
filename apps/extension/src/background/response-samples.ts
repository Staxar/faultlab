import type { ResponseSample } from "@faultlab/core";

export const SAMPLE_BYTES = 256 * 1024;
export const SAMPLE_TOTAL_BYTES = 4 * 1024 * 1024;
export const SAMPLE_ENTRIES = 100;
export const SAMPLE_DEPTH = 64;
const MAX_IN_FLIGHT = 4;
type Entry = { sample: ResponseSample; bytes: number };
type Pending = { id: string; mime?: string; epoch: number };
type Body = { body?: unknown; base64Encoded?: unknown };

function validateDepth(value: unknown, depth = 0): boolean {
  if (depth > SAMPLE_DEPTH || (typeof value === "number" && !Number.isFinite(value))) return false;
  return value === null || typeof value !== "object" || Object.values(value).every(child => validateDepth(child, depth + 1));
}

// Volatile data only. Never expose this cache as RuntimeState or a report input.
export class ResponseSamples {
  private entries = new Map<string,Entry>();
  private pending = new Map<string,Pending>();
  private epoch = 0;
  private active = false;
  private bytes = 0;
  private inFlight = 0;
  constructor(private readonly maxBytes = SAMPLE_BYTES, private readonly budget = SAMPLE_TOTAL_BYTES, private readonly capacity = SAMPLE_ENTRIES) {}
  get enabled() { return this.active; }
  setEnabled(enabled: boolean): void {
    this.clear();
    this.active = enabled;
  }
  clear(): void {
    this.epoch++;
    this.entries.clear();
    this.pending.clear();
    this.bytes = 0;
  }
  get(id: string): ResponseSample {
    if (!this.active) return {state:"unavailable",reason:"disabled"};
    const entry = this.entries.get(id);
    return entry ? {...entry.sample} : {state:"unavailable",reason:"not-captured"};
  }
  private put(id: string, sample: ResponseSample, bytes = 0): void {
    this.bytes -= this.entries.get(id)?.bytes ?? 0;
    this.entries.delete(id);
    this.entries.set(id,{sample,bytes});
    this.bytes += bytes;
    while(this.entries.size > this.capacity || this.bytes > this.budget) {
      const oldest = this.entries.keys().next().value as string;
      this.bytes -= this.entries.get(oldest)!.bytes;
      this.entries.delete(oldest);
      for(const [key,p] of this.pending) if(p.id===oldest) this.pending.delete(key);
    }
  }
  redirect(networkId: string): void {
    const previous=this.pending.get(networkId);
    if(!previous)return;
    this.pending.delete(networkId);
    this.put(previous.id,{state:"unavailable",reason:"redirect"});
  }
  begin(networkId: string,id: string): void {
    if(!this.active)return;
    this.redirect(networkId);
    this.pending.set(networkId,{id,epoch:this.epoch});
    this.put(id,{state:"pending"});
  }
  response(networkId: unknown,mime: unknown): void {
    if(typeof networkId!=="string")return;
    const pending=this.pending.get(networkId);
    if(pending && typeof mime==="string")pending.mime=mime;
  }
  fail(networkId: unknown): void {
    if(typeof networkId!=="string")return;
    const pending=this.pending.get(networkId);
    if(!pending)return;
    this.pending.delete(networkId);
    this.put(pending.id,{state:"unavailable",reason:"unreadable"});
  }
  async finish(networkId: unknown,encodedLength: unknown,read:()=>Promise<Body>): Promise<void> {
    if(!this.active||typeof networkId!=="string")return;
    const pending=this.pending.get(networkId);
    if(!pending)return;
    this.pending.delete(networkId);
    const current=()=>this.active&&pending.epoch===this.epoch&&this.entries.get(pending.id)?.sample.state==="pending";
    const unavailable=(reason: Extract<ResponseSample,{state:"unavailable"}>["reason"])=>{
      if(current())this.put(pending.id,{state:"unavailable",reason});
    };
    if(!pending.mime)return unavailable("unreadable");
    if(!/^application\/(?:[\w.+-]+\+)?json(?:\s*;|$)/i.test(pending.mime))return unavailable("non-json");
    // Encoded length includes headers, and compressed bytes are not a decoded size bound.
    // Also check the returned body before parsing; CDP may allocate it before this check.
    if(typeof encodedLength==="number"&&encodedLength>this.maxBytes)return unavailable("too-large");
    if(this.inFlight>=MAX_IN_FLIGHT)return unavailable("busy");
    this.inFlight++;
    try {
      const result=await read();
      if(!current())return;
      if(typeof result.body!=="string")return unavailable("unreadable");
      let text=result.body;
      if(result.base64Encoded===true){
        if(text.length>Math.ceil(this.maxBytes/3)*4)return unavailable("too-large");
        text=new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(text),c=>c.charCodeAt(0)));
      }
      if(text.length>this.maxBytes)return unavailable("too-large");
      const size=new TextEncoder().encode(text).byteLength;
      if(size>this.maxBytes||size>this.budget)return unavailable("too-large");
      let value:unknown;
      try{value=JSON.parse(text);}catch{return unavailable("invalid-json");}
      if(!validateDepth(value))return unavailable("too-deep");
      this.put(pending.id,{state:"available",body:text,bytes:size},size);
    }catch{
      // CDP errors can contain response metadata. Never log the exception/body.
      unavailable("unreadable");
    }finally{this.inFlight--;}
  }
}
