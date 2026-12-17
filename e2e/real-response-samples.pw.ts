import {test,expect,chromium,type Page,type Worker} from "@playwright/test";
import {createServer} from "node:http";
import path from "node:path";
import type {RecordedRequest,Scenario,FaultRule} from "../packages/core/src/index";

const secret="synthetic-response-sentinel";
async function fixture(run:(panel:Page,target:Page,worker:Worker,origin:string,calls:string[])=>Promise<void>){
  const calls:string[]=[];
  const server=createServer((req,res)=>{
    res.setHeader("Cache-Control","no-store");
    if(req.url==="/graphql"){
      let body="";req.on("data",chunk=>body+=String(chunk));req.on("end",()=>{
        const op=JSON.parse(body).operationName as string;calls.push(op);res.statusCode=op==="Two"?201:200;
        res.setHeader("Content-Type","application/json");res.end(JSON.stringify({data:op==="VisualProducts"||op==="VisualOther"?{operation:op,items:[{stock:4}],private:secret}:{operation:op}}));
      });
    }else if(req.url?.startsWith("/api/")){
      const name=req.url.slice(5);calls.push(name);
      res.setHeader("Content-Type",name==="text"?"text/plain":"application/json");
      if(name==="text")res.end("upstream text");
      else if(name==="large")res.end(JSON.stringify({data:"x".repeat(300*1024)}));
      else if(name==="invalid")res.end("{");
      else if(name==="tree")res.end(JSON.stringify({"a/b":{"~key":[{stock:4},{stock:9}]},"*":1,html:"<img src=x onerror=alert(1)>"}));
      else res.end(JSON.stringify({name,private:secret}));
    }else{res.setHeader("Content-Type","text/html");res.end("<html><title>Sample fixture</title></html>");}
  });
  await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  try{
    const address=server.address();if(!address||typeof address==="string")throw Error("Missing port");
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
const fetchBody=(target:Page,name:string)=>target.evaluate(async name=>{const r=await fetch("/api/"+name);return {status:r.status,body:await r.text()};},name);
async function requestId(panel:Page,origin:string,name:string){
  const find=async()=>((await ok(panel,{type:"GET_STATE"})).state.recorder.requests as RecordedRequest[]).slice().reverse().find(r=>r.url===origin+"/api/"+name&&r.durationMs!==undefined)?.id;
  await expect.poll(find).toBeTruthy();return (await find())!;
}
const inspect=(panel:Page,id:string)=>panel.locator('[data-request-id="'+id+'"]').getByRole("button",{name:/^Inspect request/}).click();
const sample=(panel:Page,requestId:string)=>ok(panel,{type:"GET_RESPONSE_SAMPLE",requestId}).then(r=>r.sample);

test("[FL-004-02] opt-in reads real selected JSON, clears UI and storage remains body-free",async()=>{
  await fixture(async(panel,target,worker,origin,calls)=>{
    await worker.evaluate(()=>{
      const commands:string[]=[];const original=chrome.debugger.sendCommand.bind(chrome.debugger);
      chrome.debugger.sendCommand=((...args:Parameters<typeof chrome.debugger.sendCommand>)=>{commands.push(args[1]);return original(...args);}) as typeof chrome.debugger.sendCommand;
      Object.assign(globalThis,{sampleCommands:commands});
    });
    await ok(panel,{type:"START_RECORDING"});
    const original=await fetchBody(target,"before");
    expect(original).toEqual({status:200,body:JSON.stringify({name:"before",private:secret})});
    const before=await requestId(panel,origin,"before");
    expect(await sample(panel,before)).toEqual({state:"unavailable",reason:"disabled"});
    expect(await worker.evaluate(()=> (globalThis as unknown as {sampleCommands:string[]}).sampleCommands)).not.toContain("Network.getResponseBody");
    await panel.getByRole("button",{name:"Explorer",exact:true}).click();
    // Panel was opened before recording was started by another runtime caller.
    await expect(panel.getByRole("button",{name:"Stop recording",exact:true})).toBeVisible();
    await panel.getByRole("button",{name:"Enable response capture",exact:true}).click({timeout:8000});
    await expect(panel.getByRole("button",{name:"Disable response capture",exact:true})).toBeVisible();
    expect(await sample(panel,before)).toMatchObject({reason:"not-captured"});
    const received=await fetchBody(target,"selected");
    expect(received.body).toContain(secret);
    const id=await requestId(panel,origin,"selected");
    await expect.poll(()=>sample(panel,id)).toEqual({state:"available",body:received.body,bytes:Buffer.byteLength(received.body)});
    await inspect(panel,id);
    await expect(panel.getByLabel("Captured JSON response")).toHaveText(received.body);
    const storage=()=>worker.evaluate(async()=>await chrome.storage.local.get(null));
    expect(JSON.stringify(await storage())).not.toContain(secret);
    await panel.getByRole("button",{name:"Diagnostics",exact:true}).click();
    // Inspect the actual Blob passed to the browser download boundary. Chromium
    // extension-page downloads do not reliably emit Playwright Page.download.
    // Keep the real export handler and object URL creation; assert the payload.
    await panel.evaluate(()=>{
      const original=URL.createObjectURL.bind(URL);
      const exported:{text?:string}={};
      Object.assign(globalThis,{exportedMarkdown:exported});
      URL.createObjectURL=(blob:Blob|MediaSource)=>{
        if(blob instanceof Blob)void blob.text().then(text=>{exported.text=text;});
        return original(blob);
      };
    });
    await panel.getByRole("button",{name:"Export Markdown"}).click({timeout:8000});
    const readExport=()=>panel.evaluate(()=> (globalThis as unknown as {exportedMarkdown:{text?:string}}).exportedMarkdown.text);
    await expect.poll(readExport).toContain("# FaultLab Error Observatory");
    expect(await readExport()).not.toContain(secret);
    await panel.getByRole("button",{name:"Explorer",exact:true}).click();
    await panel.getByRole("button",{name:"Clear response samples",exact:true}).click();
    await expect(panel.getByLabel("Captured JSON response")).toHaveCount(0);
    expect(await sample(panel,id)).toMatchObject({reason:"not-captured"});
    await fetchBody(target,"after-clear");
    const again=await requestId(panel,origin,"after-clear");
    await expect.poll(()=>sample(panel,again)).toMatchObject({state:"available"});
    await inspect(panel,again);
    await expect(panel.getByLabel("Captured JSON response")).toContainText(secret);
    await target.reload();
    await expect.poll(()=>sample(panel,again)).toMatchObject({reason:"not-captured"});
    await expect(panel.getByLabel("Captured JSON response")).toHaveCount(0);
    await fetchBody(target,"after-navigation");
    const final=await requestId(panel,origin,"after-navigation");
    await expect.poll(()=>sample(panel,final)).toMatchObject({state:"available"});
    await inspect(panel,final);
    await expect(panel.getByLabel("Captured JSON response")).toContainText(secret);
    await panel.getByRole("button",{name:"Stop recording",exact:true}).click();
    await expect(panel.getByLabel("Captured JSON response")).toHaveCount(0);
    expect(await sample(panel,final)).toMatchObject({reason:"disabled"});
    expect(JSON.stringify(await storage())).not.toContain(secret);
    expect(calls).toEqual(["before","selected","after-clear","after-navigation"]);
  });
});

test("[FL-004-03] explains unsupported and unreadable samples and clears on detach without changing traffic",async()=>{
  await fixture(async(panel,target,worker,origin,calls)=>{
    await ok(panel,{type:"START_RECORDING"});
    await ok(panel,{type:"SET_SAMPLE_CAPTURE",enabled:true});
    for(const [name,reason] of [["text","non-json"],["large","too-large"],["invalid","invalid-json"]]){
      const received=await fetchBody(target,name);
      expect(received.status).toBe(200);
      if(name==="text")expect(received.body).toBe("upstream text");
      if(name==="large")expect(JSON.parse(received.body).data).toHaveLength(300*1024);
      if(name==="invalid")expect(received.body).toBe("{");
      const id=await requestId(panel,origin,name);
      await expect.poll(()=>sample(panel,id)).toEqual({state:"unavailable",reason});
    }
    const valid=await fetchBody(target,"valid");
    const validId=await requestId(panel,origin,"valid");
    await expect.poll(()=>sample(panel,validId)).toMatchObject({state:"available",body:valid.body});
    // Inject a CDP read failure only, not a network response; real fixture still receives the request.
    await worker.evaluate(()=>{
      const original=chrome.debugger.sendCommand.bind(chrome.debugger);
      chrome.debugger.sendCommand=((...args:Parameters<typeof chrome.debugger.sendCommand>)=>args[1]==="Network.getResponseBody"?Promise.reject(Error("Synthetic CDP read failure")):original(...args)) as typeof chrome.debugger.sendCommand;
    });
    const received=await fetchBody(target,"unreadable");
    expect(received.body).toContain(secret);
    const id=await requestId(panel,origin,"unreadable");
    await expect.poll(()=>sample(panel,id)).toEqual({state:"unavailable",reason:"unreadable"});
    await target.close();
    await expect.poll(()=>sample(panel,id)).toEqual({state:"unavailable",reason:"disabled"});
    expect(await sample(panel,validId)).toEqual({state:"unavailable",reason:"disabled"});
    expect(calls).toEqual(["text","large","invalid","valid","unreadable"]);
    expect(JSON.stringify(await worker.evaluate(async()=>await chrome.storage.local.get(null)))).not.toContain(secret);
  });
});

test("[FL-006-02] selects independent real GraphQL operation instances at one endpoint",async({},info)=>{
  await fixture(async(panel,target,worker,origin,calls)=>{
    await ok(panel,{type:"START_RECORDING"});
    await ok(panel,{type:"SET_SAMPLE_CAPTURE",enabled:true});
    const gql=(operationName:string)=>target.evaluate(async operationName=>{
      const r=await fetch("/graphql",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operationName,query:"query "+operationName+" { data }"})});
      return {status:r.status,body:await r.text()};
    },operationName);
    const one=await gql("One"),two=await gql("Two"),another=await gql("One");
    expect(one).toEqual({status:200,body:'{"data":{"operation":"One"}}'});
    expect(two).toEqual({status:201,body:'{"data":{"operation":"Two"}}'});
    expect(another).toEqual(one);
    const read=async()=>((await ok(panel,{type:"GET_STATE"})).state.recorder.requests as RecordedRequest[]).filter(r=>r.url===origin+"/graphql"&&r.durationMs!==undefined);
    await expect.poll(async()=> (await read()).length).toBe(3);
    const records=await read();expect(new Set(records.map(r=>r.id)).size).toBe(3);
    expect(records.map(r=>r.graphqlOperationName)).toEqual(["One","Two","One"]);
    for(const record of records)await expect.poll(()=>sample(panel,record.id)).toMatchObject({state:"available"});
    await panel.getByRole("button",{name:"Explorer",exact:true}).click();
    await expect(panel.getByRole("heading",{name:"API Explorer"})).toBeVisible();
    await expect(panel.locator(".explorer-group")).toHaveCount(2);
    await expect(panel.locator(".explorer-instance")).toHaveCount(3);
    const detail=panel.getByRole("region",{name:"Request details"});
    for(const record of [records[0],records[1],records[2],records[0]]){
      await inspect(panel,record.id);
      await expect(detail).toContainText(record.id);
      await expect(detail).toContainText(record.graphqlOperationName!);
      await expect(detail).toContainText(String(record.status));
      await expect(panel.getByLabel("Captured JSON response")).toHaveText(record.graphqlOperationName==="One"?one.body:two.body);
    }
    await panel.setViewportSize({width:480,height:800});
    await panel.screenshot({path:info.outputPath("explorer-real-graphql-480.png"),fullPage:true});
    expect(calls).toEqual(["One","Two","One"]);
    expect(JSON.stringify(await worker.evaluate(async()=>await chrome.storage.local.get(null)))).not.toContain('{"data":{"operation"');
    await ok(panel,{type:"STOP_RECORDING"});
    await expect(panel.getByLabel("Captured JSON response")).toHaveCount(0);
  });
});

async function openTree(panel:Page,target:Page,origin:string){
  await ok(panel,{type:"START_RECORDING"});await ok(panel,{type:"SET_SAMPLE_CAPTURE",enabled:true});
  await fetchBody(target,"tree");const id=await requestId(panel,origin,"tree");
  await expect.poll(()=>sample(panel,id)).toMatchObject({state:"available"});
  await expect(panel.getByRole("button",{name:"Stop recording",exact:true})).toBeVisible();
  await inspect(panel,id);return panel.getByRole("tree",{name:"JSON response tree"});
}
test("[FL-007-02] searches real JSON, selects escaped paths and array wildcards",async({},info)=>{
  await fixture(async(panel,target,_worker,origin)=>{
    const tree=await openTree(panel,target,origin);
    const search=panel.getByRole("searchbox",{name:"Search JSON"});
    await search.fill("stock");
    await expect(tree.getByRole("treeitem").filter({hasText:"stock"})).toHaveCount(2);
    await tree.getByRole("treeitem").filter({hasText:"stock"}).first().click();
    const pointer=panel.getByLabel("Selected JSON Pointer");
    await expect(pointer).toHaveText("/a~1b/~0key/0/stock");
    await panel.getByLabel("All matching array items").check();
    await expect(pointer).toHaveText("/a~1b/~0key/*/stock");
    await panel.setViewportSize({width:320,height:900});
    await expect.poll(()=>panel.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
    await panel.screenshot({path:info.outputPath("json-tree-320.png"),fullPage:true});
    await panel.setViewportSize({width:960,height:900});
    await panel.screenshot({path:info.outputPath("json-tree-960.png"),fullPage:true});
    await search.fill("");await tree.getByRole("treeitem").filter({hasText:"html"}).click();
    await expect(tree).toContainText("<img src=x onerror=alert(1)>");
    await expect(tree.locator("img")).toHaveCount(0);
    await tree.getByRole("treeitem").filter({hasText:"*"}).click();
    await expect(panel.getByRole("button",{name:"Copy path"})).toBeDisabled();
    await ok(panel,{type:"STOP_RECORDING"});await expect(tree).toHaveCount(0);
  });
});
test("[FL-007-03] keyboard navigates and expands real response tree",async()=>{
  await fixture(async(panel,target,_worker,origin)=>{
    const tree=await openTree(panel,target,origin);
    const root=tree.getByRole("treeitem").first();await root.focus();
    await root.press("ArrowDown");
    const first=tree.getByRole("treeitem").filter({hasText:"a/b"});
    await expect(first).toBeFocused();
    await first.press("ArrowRight");await expect(first).toHaveAttribute("aria-expanded","true");
    await first.press("ArrowRight");await expect(tree.getByRole("treeitem").filter({hasText:"~key"})).toBeFocused();
    await panel.keyboard.press("ArrowLeft");await expect(first).toBeFocused();
    await panel.keyboard.press("Home");await expect(root).toBeFocused();
    await expect(panel.getByLabel("Selected JSON Pointer")).toHaveText("(root)");
  });
});

const visualFetch=(target:Page,operationName:string)=>target.evaluate(async operationName=>{const r=await fetch("/graphql",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operationName,query:"query "+operationName+" { data }"})});return {status:r.status,body:await r.json()};},operationName);
async function authorVisual(panel:Page,target:Page,origin:string){
  await target.bringToFront();
  await panel.getByRole("button",{name:"Start recording",exact:true}).click();
  await panel.getByRole("button",{name:"Enable response capture",exact:true}).click();
  await expect(panel.getByRole("button",{name:"Disable response capture",exact:true})).toBeVisible();
  const original=await visualFetch(target,"VisualProducts");
  expect(original.body.data.items[0].stock).toBe(4);
  const find=async()=>((await ok(panel,{type:"GET_STATE"})).state.recorder.requests as RecordedRequest[]).find(r=>r.url===origin+"/graphql"&&r.graphqlOperationName==="VisualProducts"&&r.durationMs!==undefined)?.id;
  await expect.poll(find).toBeTruthy();const id=(await find())!;
  await inspect(panel,id);await panel.getByRole("searchbox",{name:"Search JSON"}).fill("stock");
  await panel.getByRole("treeitem").filter({hasText:"stock"}).click();
  await panel.getByRole("button",{name:"Modify selected field"}).click();
  await panel.getByLabel("Replacement value",{exact:true}).fill("0");
  await panel.getByRole("button",{name:"Preview change"}).click();
  await expect(panel.getByLabel("Modified response")).toContainText('"stock":0');
  await panel.getByRole("button",{name:"Review and save override"}).click();
  const dialog=panel.getByRole("dialog");await expect(dialog).toBeVisible();
  await dialog.getByRole("button",{name:"Save changes",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await target.bringToFront();
  await panel.getByRole("button",{name:/^Visual data override/}).click();
  await expect(panel.getByRole("button",{name:"Stop scenario",exact:true})).toBeVisible();
  const state=(await ok(panel,{type:"GET_STATE"})).state;
  const scenario=state.scenarios.find((s:{id:string})=>s.id===state.activeScenarioId);
  expect(scenario.rules[0].matcher).toEqual({urlEndpoint:origin+"/graphql",methods:["POST"],resourceTypes:["fetch"],graphqlOperationName:"VisualProducts"});
  expect(scenario.rules[0].action.mutations).toEqual([{op:"set",path:"/data/items/0/stock",json:"0"}]);
  return original;
}
test("[FL-008-02] authors a real GraphQL override from selected tree field without manual matcher or sample",async({},info)=>{
  await fixture(async(panel,target,_worker,origin)=>{
    const original=await authorVisual(panel,target,origin);
    const changed=await visualFetch(target,"VisualProducts");
    expect(changed).toEqual({status:original.status,body:{data:{...original.body.data,items:[{stock:0}]}}});
    await panel.screenshot({path:info.outputPath("visual-override-active.png"),fullPage:true});
  });
});
test("[FL-008-03] visual rule preserves unrelated traffic and restoration without persisting captured body",async()=>{
  await fixture(async(panel,target,worker,origin)=>{
    const original=await authorVisual(panel,target,origin);
    expect((await visualFetch(target,"VisualProducts")).body.data.items[0].stock).toBe(0);
    expect((await visualFetch(target,"VisualOther")).body.data.items[0].stock).toBe(4);
    const stored=await worker.evaluate(async()=>await chrome.storage.local.get("faultlab.runtime"));
    expect(JSON.stringify(stored)).not.toContain(secret);
    const state=(await ok(panel,{type:"GET_STATE"})).state;
    const scenario=state.scenarios.find((s:{id:string})=>s.id===state.activeScenarioId);
    expect(scenario.rules[0].action.mutations).toEqual([{op:"set",path:"/data/items/0/stock",json:"0"}]);
    await panel.getByRole("button",{name:"Stop scenario",exact:true}).click();
    expect(await visualFetch(target,"VisualProducts")).toEqual(original);
  });
});

const feedbackRule=(id:string,origin:string,name:string,value:string,maxApplications?:number)=>({id,name:id,enabled:true,matcher:{urlEndpoint:origin+"/api/"+name,methods:["GET"]},action:{type:"mutate",probability:1,mutations:[{op:"set",path:"/name",json:JSON.stringify(value)}]},...(maxApplications===undefined?{}:{maxApplications})});
async function activateFeedback(panel:Page,target:Page,rules:ReturnType<typeof feedbackRule>[]){
  const scenario={id:"feedback-scenario",name:"Feedback fixture",description:"",builtIn:false,rules};
  await ok(panel,{type:"CREATE_SCENARIO",scenario});await target.bringToFront();
  await ok(panel,{type:"ACTIVATE_SCENARIO",scenarioId:scenario.id});
  await expect(panel.getByRole("region",{name:"Rule feedback"})).toBeVisible();
  return scenario;
}
async function assertCounts(panel:Page,id:string,counts:number[]){
  const row=panel.getByRole("article",{name:"Feedback for "+id});
  await expect(row).toBeVisible();
  for(const [index,label] of ["Matched","Applied","Skipped","Errors"].entries())await expect(row.getByLabel(label,{exact:true})).toHaveText(String(counts[index]));
  return row;
}
test("[FL-009-02] real response outcomes agree with visible counters, including failed fulfillment and limit",async()=>{
  await fixture(async(panel,target,worker,origin,calls)=>{
    const scenario=await activateFeedback(panel,target,[feedbackRule("noop",origin,"noop","noop"),feedbackRule("change",origin,"change","changed",1),feedbackRule("invalid",origin,"invalid","changed")]);
    expect(JSON.parse((await fetchBody(target,"noop")).body).name).toBe("noop");
    expect((await fetchBody(target,"invalid")).body).toBe("{");
    // Inject only a one-shot transport failure at the debugger boundary. The
    // real paused response is continued by FaultLab and observed by Chromium.
    await worker.evaluate(()=>{
      const original=chrome.debugger.sendCommand.bind(chrome.debugger);let rejectNext=true;
      chrome.debugger.sendCommand=((...args:Parameters<typeof chrome.debugger.sendCommand>)=>{
        if(rejectNext&&args[1]==="Fetch.fulfillRequest"){rejectNext=false;return Promise.reject(Error("Synthetic fulfillment failure"));}
        return original(...args);
      }) as typeof chrome.debugger.sendCommand;
    });
    expect(JSON.parse((await fetchBody(target,"change")).body).name).toBe("change");
    expect(JSON.parse((await fetchBody(target,"change")).body).name).toBe("changed");
    expect(JSON.parse((await fetchBody(target,"change")).body).name).toBe("change");
    await expect(await assertCounts(panel,"noop",[1,0,1,0])).toContainText("Unchanged response: 1");
    await expect(await assertCounts(panel,"invalid",[1,0,1,0])).toContainText("Invalid JSON: 1");
    const row=await assertCounts(panel,"change",[3,1,1,1]);
    await expect(row).toContainText("Response fulfillment failed: 1");
    await expect(row).toContainText("Application limit exhausted: 1");
    const snapshot=await ok(panel,{type:"GET_RULE_FEEDBACK"});
    expect(JSON.stringify(snapshot)).not.toContain(secret);
    expect(JSON.stringify(snapshot)).not.toContain(origin);
    expect(JSON.stringify(await worker.evaluate(async()=>await chrome.storage.local.get("faultlab.runtime")))).not.toContain('"matched"');
    expect(calls).toEqual(["noop","invalid","change","change","change"]);
    await ok(panel,{type:"DEACTIVATE_SCENARIO"});
    await expect(panel.getByRole("region",{name:"Rule feedback"})).toHaveCount(0);
    await target.bringToFront();await ok(panel,{type:"ACTIVATE_SCENARIO",scenarioId:scenario.id});
    await assertCounts(panel,"change",[0,0,0,0]);
    expect(JSON.parse((await fetchBody(target,"change")).body).name).toBe("changed");
    await assertCounts(panel,"change",[1,1,0,0]);
  });
});
test("[FL-009-03] warns about overlapping rules while preserving first eligible response action",async()=>{
  await fixture(async(panel,target,_worker,origin,calls)=>{
    await activateFeedback(panel,target,[feedbackRule("first",origin,"overlap","first"),feedbackRule("second",origin,"overlap","second")]);
    await expect(panel.getByText("Potential overlap:",{exact:false})).toBeVisible();
    expect(JSON.parse((await fetchBody(target,"overlap")).body).name).toBe("first");
    await assertCounts(panel,"first",[1,1,0,0]);
    await expect(await assertCounts(panel,"second",[1,0,1,0])).toContainText("Earlier matching rule selected: 1");
    expect(calls).toEqual(["overlap"]);
  });
});

test("[FL-010-03] recovers from external debugger detach and reauthors a real visual override",async({},info)=>{
  await fixture(async(panel,target,_worker,origin,calls)=>{
    expect(await panel.evaluate(()=>chrome.runtime.getManifest().version)).toBe("0.3.0");
    await expect(panel.getByLabel("Build version")).toHaveText("v0.3.0");
    await ok(panel,{type:"START_RECORDING"});
    await ok(panel,{type:"SET_SAMPLE_CAPTURE",enabled:true});
    const before=await fetchBody(target,"recovery");
    const id=await requestId(panel,origin,"recovery");
    await expect.poll(()=>sample(panel,id)).toMatchObject({state:"available"});
    await panel.evaluate(async origin=>{
      const tab=(await chrome.tabs.query({})).find(t=>t.url===origin+"/");
      if(tab?.id==null)throw Error("Missing target");
      await chrome.debugger.detach({tabId:tab.id});
    },origin);
    await expect.poll(async()=> (await ok(panel,{type:"GET_STATE"})).state.recorder.active).toBe(false);
    await expect.poll(async()=> (await ok(panel,{type:"GET_SAMPLE_STATUS"})).sampleCaptureEnabled).toBe(false);
    await expect.poll(()=>sample(panel,id)).toMatchObject({state:"unavailable"});
    expect(await fetchBody(target,"recovery")).toEqual(before);
    await expect(panel.getByRole("button",{name:"Start recording",exact:true})).toBeVisible();
    const original=await authorVisual(panel,target,origin);
    expect((await visualFetch(target,"VisualProducts")).body.data.items[0].stock).toBe(0);
    for(const width of [320,480,960]){
      await panel.setViewportSize({width,height:900});
      await expect.poll(()=>panel.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
      await panel.screenshot({path:info.outputPath("release-real-"+width+".png"),fullPage:true});
    }
    await panel.getByRole("button",{name:"Stop scenario",exact:true}).click();
    expect(await visualFetch(target,"VisualProducts")).toEqual(original);
    await ok(panel,{type:"STOP_RECORDING"});
    expect(calls).toEqual(["recovery","recovery","VisualProducts","VisualProducts","VisualProducts"]);
  });
});

test("[FL-011-02] composes independent saved rules and preserves real active session until explicit activation",async({},info)=>{
  test.setTimeout(60000);
  await fixture(async(panel,target,_worker,origin,calls)=>{
    const rule=(id:string,name:string,endpoint:string,value:string,maxApplications?:number):FaultRule=>({
      id,name,enabled:true,matcher:{urlEndpoint:origin+"/api/"+endpoint,methods:["GET"]},
      action:{type:"mutate",probability:1,mutations:[{op:"set",path:"/name",json:JSON.stringify(value)}]},
      ...(maxApplications===undefined?{}:{maxApplications}),
    });
    const first:Scenario={id:"source-a",name:"Source A",description:"Original A",builtIn:false,rules:[
      rule("shared","First priority","compose-a","source-a",2),
      rule("excluded","Excluded rule","compose-excluded","excluded"),
    ]};
    const second:Scenario={id:"source-b",name:"Source B",description:"Original B",builtIn:false,rules:[
      rule("shared","Second priority","compose-a","source-b"),
      rule("different","Independent endpoint","compose-b","another"),
    ]};
    const scenarios=async()=>((await ok(panel,{type:"GET_STATE"})).state.scenarios as Scenario[]);
    const checkOriginals=async()=>expect((await scenarios()).filter(s=>s.id===first.id||s.id===second.id)).toEqual([first,second]);
    const response=async(name:string)=>JSON.parse((await fetchBody(target,name)).body).name;
    await ok(panel,{type:"CREATE_SCENARIO",scenario:first});
    await ok(panel,{type:"CREATE_SCENARIO",scenario:second});
    await target.bringToFront();
    await ok(panel,{type:"ACTIVATE_SCENARIO",scenarioId:first.id});
    expect(await response("compose-a")).toBe("source-a");
    await panel.getByRole("button",{name:"Overrides",exact:true}).click();
    await expect(panel.getByRole("button",{name:"Configure Source A"})).toBeVisible();
    const open=()=>panel.getByRole("button",{name:"Compose scenario",exact:true}).click();
    const dialog=panel.getByRole("dialog");
    await open();
    await expect(dialog.getByRole("button",{name:"Review composed scenario"})).toBeDisabled();
    await dialog.getByRole("button",{name:"Duplicate Source A",exact:true}).click();
    await expect(dialog.getByLabel("Scenario name")).toHaveValue("Source A (copy)");
    await expect(dialog.getByLabel("Rule name")).toHaveCount(2);
    await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(dialog).toHaveCount(0);
    expect((await scenarios()).some(s=>s.name==="Source A (copy)")).toBe(false);
    await open();
    // Select B first; the stored source order must still give A precedence.
    await dialog.getByRole("button",{name:"Select all from Source B",exact:true}).click();
    await dialog.getByRole("checkbox",{name:"Source A: First priority",exact:true}).check();
    await expect(dialog.getByRole("checkbox",{name:"Source A: Excluded rule",exact:true})).not.toBeChecked();
    const order=dialog.getByRole("region",{name:"Selected rule order"});
    await expect(order.getByRole("listitem")).toHaveText(["Source A · First priority","Source B · Second priority","Source B · Independent endpoint"]);
    await expect(dialog.getByRole("region",{name:"Potential rule conflicts"})).toContainText("First priority → Second priority");
    for(const width of [320,480,960]){
      await panel.setViewportSize({width,height:900});
      await order.scrollIntoViewIfNeeded();
      await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      await expect.poll(()=>panel.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
      await panel.screenshot({path:info.outputPath("composition-"+width+".png")});
    }
    await dialog.getByRole("button",{name:"Review composed scenario",exact:true}).click();
    await expect(dialog.getByLabel("Scenario name")).toHaveValue("Composed scenario");
    await expect(dialog.getByLabel("Rule name")).toHaveCount(3);
    await dialog.getByLabel("Scenario name").fill("Independent composition");
    await dialog.getByLabel("Replacement JSON").first().fill('"copy-a"');
    await dialog.getByRole("button",{name:"Save changes",exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(panel.getByText("Active · Source A",{exact:true})).toBeVisible();
    await checkOriginals();
    const saved=(await scenarios()).find(s=>s.name==="Independent composition")!;
    expect(saved).toBeTruthy();
    expect(saved.rules.map(r=>r.name)).toEqual(["First priority","Second priority","Independent endpoint"]);
    expect(saved.id).not.toBe(first.id);expect(saved.id).not.toBe(second.id);
    expect(new Set(saved.rules.map(r=>r.id)).size).toBe(3);
    for(const copied of saved.rules)expect(["shared","excluded","different"]).not.toContain(copied.id);
    // Saving a copy must not reset the source scenario's application limit.
    expect(await response("compose-a")).toBe("source-a");
    expect(await response("compose-a")).toBe("compose-a");
    await target.bringToFront();
    await panel.getByRole("button",{name:/^Independent composition/}).click();
    await expect(panel.getByText("Active · Independent composition",{exact:true})).toBeVisible();
    expect(await response("compose-a")).toBe("copy-a");
    expect(await response("compose-a")).toBe("copy-a");
    expect(await response("compose-a")).toBe("source-b");
    expect(await response("compose-b")).toBe("another");
    expect(await response("compose-excluded")).toBe("compose-excluded");
    await panel.getByRole("button",{name:"Stop scenario",exact:true}).click();
    expect(await response("compose-a")).toBe("compose-a");
    await checkOriginals();
    expect(calls).toEqual(["compose-a","compose-a","compose-a","compose-a","compose-a","compose-a","compose-b","compose-excluded","compose-a"]);
  });
});
