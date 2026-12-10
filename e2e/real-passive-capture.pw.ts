import { test,expect,chromium,type Page,type Worker } from "@playwright/test";
import {createServer} from "node:http";
import path from "node:path";
import type {RecordedRequest} from "../packages/core/src/index";

async function fixture(run:(panel:Page,target:Page,worker:Worker,origin:string,calls:string[])=>Promise<void>){
  const calls:string[]=[];
  const server=createServer((req,res)=>{
    res.setHeader("Cache-Control","no-store");
    if(req.url?.startsWith("/api")){
      calls.push("REST");res.setHeader("Content-Type","application/json");res.end('{"rest":true}');
    }else if(req.url==="/graphql"){
      let body="";req.on("data",chunk=>body+=String(chunk));req.on("end",()=>{
        const operation=JSON.parse(body).operationName as string;
        calls.push(operation);res.statusCode=201;res.setHeader("Content-Type","application/json");
        setTimeout(()=>res.end(JSON.stringify({data:operation})),30);
      });
    }else{res.setHeader("Content-Type","text/html");res.end("<html><title>Passive capture fixture</title></html>");}
  });
  await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  try{
    const address=server.address();if(!address||typeof address==="string")throw new Error("Missing port");
    const origin=`http://127.0.0.1:${address.port}`,extension=path.resolve("apps/extension/dist");
    const context=await chromium.launchPersistentContext("",{channel:"chromium",headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
    try{
      const worker=context.serviceWorkers()[0]??await context.waitForEvent("serviceworker");
      const panel=await context.newPage();await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      const target=await context.newPage();await target.goto(origin+"/");await target.bringToFront();
      await run(panel,target,worker,origin,calls);
    }finally{await context.close();}
  }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
}
const send=(panel:Page,message:unknown)=>panel.evaluate(value=>chrome.runtime.sendMessage(value),message);
async function ok(panel:Page,message:unknown){const result=await send(panel,message);expect(result.ok,result.error).toBe(true);return result;}
const api=(target:Page)=>target.evaluate(async()=>{const r=await fetch("/api?token=synthetic-secret");return {status:r.status,body:await r.json()};});
const gql=(target:Page,operationName:string)=>target.evaluate(async operationName=>{
  const r=await fetch("/graphql",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operationName,query:"query "+operationName+" { data }",variables:{secret:"synthetic-secret"}})});
  return {status:r.status,body:await r.json()};
},operationName);

test("[FL-003-02] observes real REST and separate same-URL GraphQL operations without modifying responses",async()=>{
  await fixture(async(panel,target,worker,origin,calls)=>{
    await ok(panel,{type:"START_RECORDING"});
    expect(await api(target)).toEqual({status:200,body:{rest:true}});
    expect(await gql(target,"One")).toEqual({status:201,body:{data:"One"}});
    expect(await gql(target,"Two")).toEqual({status:201,body:{data:"Two"}});
    const read=async()=>((await ok(panel,{type:"GET_STATE"})).state.recorder.requests as RecordedRequest[]).filter(r=>r.url===origin+"/api"||r.url===origin+"/graphql");
    await expect.poll(async()=> (await read()).filter(r=>r.durationMs!==undefined).length).toBe(3);
    const observed=await read();
    expect(observed).toHaveLength(3);
    expect(new Set(observed.map(r=>r.id)).size).toBe(3);
    expect(observed).toEqual(expect.arrayContaining([
      expect.objectContaining({url:origin+"/api",method:"GET",status:200,resourceType:"fetch",durationMs:expect.any(Number)}),
      expect.objectContaining({url:origin+"/graphql",method:"POST",graphqlOperationName:"One",status:201}),
      expect.objectContaining({url:origin+"/graphql",method:"POST",graphqlOperationName:"Two",status:201})
    ]));
    expect(observed.filter(r=>r.method==="POST").every(r=>r.durationMs!>=20)).toBe(true);
    expect(calls).toEqual(["REST","One","Two"]);
    const state=await ok(panel,{type:"GET_STATE"});expect(state.state.enabled).toBe(false);
    const discovered=await ok(panel,{type:"GET_DISCOVERED_DATA"});
    expect(discovered.discovered.graphqlOperations).toEqual(["One","Two"]);
    expect(discovered.discovered.urls).toEqual(expect.arrayContaining([origin+"/api",origin+"/graphql"]));
    await ok(panel,{type:"STOP_RECORDING"});
    const persisted=await worker.evaluate(async()=>await chrome.storage.local.get("faultlab.runtime"));
    expect(JSON.stringify(persisted)).not.toContain("synthetic-secret");
    expect((await read()).map(r=>r.status)).toEqual([200,201,201]);
  });
});

test("[FL-003-03] passive mode sends no Fetch commands or pauses; injection can toggle independently",async()=>{
  await fixture(async(panel,target,worker,_origin,calls)=>{
    // Observe actual extension transport calls and browser events; never mock CDP.
    await worker.evaluate(()=>{
      const commands:string[]=[],events:string[]=[];
      const original=chrome.debugger.sendCommand.bind(chrome.debugger);
      chrome.debugger.sendCommand=((...args:Parameters<typeof chrome.debugger.sendCommand>)=>{
        commands.push(args[1]);return original(...args);
      }) as typeof chrome.debugger.sendCommand;
      chrome.debugger.onEvent.addListener((_source,method)=>events.push(method));
      Object.assign(globalThis,{faultlabProbe:{commands,events}});
    });
    const trace=()=>worker.evaluate(()=> (globalThis as unknown as {faultlabProbe:{commands:string[];events:string[]}}).faultlabProbe);
    await ok(panel,{type:"START_RECORDING"});
    await ok(panel,{type:"START_ERROR_MONITORING"});
    expect(await api(target)).toEqual({status:200,body:{rest:true}});
    let probe=await trace();
    expect(probe.commands).toContain("Network.enable");
    expect(probe.events).toContain("Network.requestWillBeSent");
    expect(probe.commands.filter(c=>c.startsWith("Fetch."))).toEqual([]);
    expect(probe.commands).not.toContain("Network.emulateNetworkConditions");
    expect(probe.events).not.toContain("Fetch.requestPaused");
    await ok(panel,{type:"ACTIVATE_SCENARIO",scenarioId:"backend-down"});
    expect((await api(target)).status).toBe(500);
    probe=await trace();
    expect(probe.commands).toContain("Fetch.enable");
    expect(probe.events).toContain("Fetch.requestPaused");
    await ok(panel,{type:"DEACTIVATE_SCENARIO"});
    const stopped=await trace();expect(stopped.commands).toContain("Fetch.disable");
    const pauses=stopped.events.filter(e=>e==="Fetch.requestPaused").length;
    const commands=stopped.commands.filter(c=>c.startsWith("Fetch.")).length;
    expect(await api(target)).toEqual({status:200,body:{rest:true}});
    probe=await trace();
    expect(probe.events.filter(e=>e==="Fetch.requestPaused")).toHaveLength(pauses);
    expect(probe.commands.filter(c=>c.startsWith("Fetch."))).toHaveLength(commands);
    expect(calls).toEqual(["REST","REST"]);
    expect((await ok(panel,{type:"GET_STATE"})).state.recorder.active).toBe(true);
    await ok(panel,{type:"STOP_RECORDING"});await ok(panel,{type:"STOP_ERROR_MONITORING"});
  });
});
