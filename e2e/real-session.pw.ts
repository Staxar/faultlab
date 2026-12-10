import { test, expect, chromium, type Page } from "@playwright/test";
import { createServer } from "node:http";
import path from "node:path";

async function fixture(run: (panel: Page, target: Page, url: string, count: () => number) => Promise<void>) {
  let requests = 0;
  const server = createServer((req,res)=>{
    res.setHeader("Cache-Control","no-store");
    if(req.url==="/api"){requests++;res.setHeader("Content-Type","application/json");res.end('{"original":true}');}
    else {res.setHeader("Content-Type","text/html");res.end("<html><title>Session fixture</title></html>");}
  });
  await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  try{
    const address=server.address();
    if(!address||typeof address==="string")throw new Error("Missing port");
    const extension=path.resolve("apps/extension/dist");
    const context=await chromium.launchPersistentContext("",{channel:"chromium",headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
    try{
      const worker=context.serviceWorkers()[0]??await context.waitForEvent("serviceworker");
      const panel=await context.newPage();
      await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      const target=await context.newPage();
      const url=`http://127.0.0.1:${address.port}/`;
      await target.goto(url);await target.bringToFront();
      await run(panel,target,url,()=>requests);
    }finally{await context.close();}
  }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
}
const send=(panel:Page,message:unknown)=>panel.evaluate(value=>chrome.runtime.sendMessage(value),message);
const request=(page:Page)=>page.evaluate(async()=>{const r=await fetch("/api",{cache:"no-store"});return {status:r.status,body:await r.text()};});
const original={status:200,body:'{"original":true}'};
async function ok(panel:Page,message:unknown){const result=await send(panel,message);expect(result.ok,result.error).toBe(true);return result;}

test("[FL-002-02] session stays on selected tab and closes without leaking injection",async()=>{
  await fixture(async(panel,target,url,count)=>{
    await ok(panel,{type:"ACTIVATE_SCENARIO",scenarioId:"backend-down"});
    expect((await request(target)).status).toBe(500);
    const other=await target.context().newPage();
    await other.goto(url);await other.bringToFront();
    expect(await request(other)).toEqual(original);
    expect((await send(panel,{type:"START_RECORDING"})).ok).toBe(false);
    expect((await send(panel,{type:"ACTIVATE_SCENARIO",scenarioId:"backend-down"})).ok).toBe(false);
    expect((await request(target)).status).toBe(500);
    // Close the owner while a real request is held; the other tab remains untouched.
    await target.bringToFront();
    await ok(panel,{type:"CREATE_SCENARIO",scenario:{id:"closing-held",name:"Closing held request",description:"",builtIn:false,rules:[{id:"hold",name:"Hold",enabled:true,matcher:{urlEndpoint:url+"api"},action:{type:"timeout",timeoutMs:10000,probability:1}}]}});
    await ok(panel,{type:"ACTIVATE_SCENARIO",scenarioId:"closing-held"});
    const beforeClose=count();
    const waiting=request(target).then(()=>null,()=>null);
    // The URL may have been observed earlier, so clear the navigation's discovery first.
    // Wait for the new request to be seen by the recorder, not merely the old URL.
    await ok(panel,{type:"START_RECORDING"});
    const pending=request(target).then(()=>null,()=>null);
    await expect.poll(async()=> (await send(panel,{type:"GET_STATE"})).state.recorder.requests.some((r:{url:string})=>r.url===url+"api")).toBe(true);
    expect(count()).toBe(beforeClose);
    await other.bringToFront();
    expect(await request(other)).toEqual(original);
    await target.close();
    await Promise.all([waiting,pending]);
    await expect.poll(async()=> (await send(panel,{type:"GET_STATE"})).state.enabled).toBe(false);
    expect(await request(other)).toEqual(original);
    await ok(panel,{type:"ACTIVATE_SCENARIO",scenarioId:"backend-down"});
    expect((await request(other)).status).toBe(500);
    await ok(panel,{type:"DEACTIVATE_SCENARIO"});
    expect(await request(other)).toEqual(original);
    expect(count()).toBeGreaterThanOrEqual(4);
  });
});
test("[FL-002-03] stopping injection releases one held request while recording remains active",async()=>{
  await fixture(async(panel,target,url,count)=>{
    await ok(panel,{type:"START_RECORDING"});
    await ok(panel,{type:"START_ERROR_MONITORING"});
    const probe=()=>panel.evaluate(async url=>{
      const tab=(await chrome.tabs.query({})).find(t=>t.url===url);
      if(tab?.id==null)throw new Error("Missing session target");
      try {
        await chrome.debugger.sendCommand({tabId:tab.id},"Runtime.evaluate",{expression:"1"});
        return {ok:true};
      }catch(error){return {ok:false,error:String(error)};}
    },url);
    expect(await probe()).toEqual({ok:true});
    await ok(panel,{type:"CREATE_SCENARIO",scenario:{id:"held",name:"Held request",description:"",builtIn:false,rules:[{id:"hold",name:"Hold",enabled:true,matcher:{urlEndpoint:url+"api"},action:{type:"timeout",timeoutMs:10000,probability:1}}]}});
    await ok(panel,{type:"ACTIVATE_SCENARIO",scenarioId:"held"});
    const waiting=request(target);
    await expect.poll(async()=> (await send(panel,{type:"GET_DISCOVERED_DATA"})).discovered.urls).toContain(url+"api");
    expect(count()).toBe(0);
    const stopped=await ok(panel,{type:"DEACTIVATE_SCENARIO"});
    expect(stopped.state.recorder.active).toBe(true);
    expect(stopped.state.errorMonitor.active).toBe(true);
    expect(await waiting).toEqual(original);
    expect(count()).toBe(1);
    expect(await request(target)).toEqual(original);
    expect(count()).toBe(2);
    const recorded=await ok(panel,{type:"GET_STATE"});
    expect(recorded.state.recorder.requests.some((r:{url:string})=>r.url===url+"api")).toBe(true);
    await ok(panel,{type:"STOP_RECORDING"});
    await ok(panel,{type:"STOP_ERROR_MONITORING"});
    expect(await request(target)).toEqual(original);
    expect(count()).toBe(3);
    // getTargets().attached also includes Playwright's own CDP connection.
    // Probe the extension-owned session instead; only its own attachment grants access.
    expect(await probe()).toEqual({ok:false,error:expect.stringMatching(/not attached/i)});
  });
});
