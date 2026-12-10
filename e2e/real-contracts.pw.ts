import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import path from "node:path";

test("[FL-001-03] invalid runtime messages leave real storage and active injection unchanged", async () => {
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.url === "/api") { res.setHeader("Content-Type","application/json"); res.end('{"ok":true}'); }
    else { res.setHeader("Content-Type","text/html"); res.end("<html><title>Contract fixture</title></html>"); }
  });
  await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  try {
    const address=server.address();
    if (!address || typeof address==="string") throw new Error("Missing fixture address");
    const extension=path.resolve("apps/extension/dist");
    const context=await chromium.launchPersistentContext("",{channel:"chromium",headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
    try {
      const worker=context.serviceWorkers()[0]??await context.waitForEvent("serviceworker");
      const panel=await context.newPage();
      await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      const target=await context.newPage();
      await target.goto(`http://127.0.0.1:${address.port}/`);
      await target.bringToFront();
      const send=(message:unknown)=>panel.evaluate(value=>chrome.runtime.sendMessage(value),message);
      const readStorage=()=>worker.evaluate(async()=> (await chrome.storage.local.get("faultlab.runtime"))["faultlab.runtime"]);
      const request=()=>target.evaluate(async()=> (await fetch("/api",{cache:"no-store"})).status);
      expect(await request()).toBe(200);
      expect((await send({type:"ACTIVATE_SCENARIO",scenarioId:"backend-down"})).ok).toBe(true);
      expect(await request()).toBe(500);
      const before=await readStorage();
      expect(before.enabled).toBe(true);
      expect(before.activeScenarioId).toBe("backend-down");
      const invalid=[
        {type:"SET_ENABLED",enabled:"false"},
        {type:"DEACTIVATE_SCENARIO",unexpected:true},
        {type:"ACTIVATE_SCENARIO",scenarioId:"x".repeat(201)},
        {type:"UPDATE_SCENARIO",scenario:{...before.scenarios[0],rules:[{...before.scenarios[0].rules[0],action:{type:"error",status:500,probability:"1"}}]}},
        {type:"CREATE_NOTE",body:"x".repeat(2001)},
        {type:"UNKNOWN"},
      ];
      for(const message of invalid){
        expect(await send(message)).toEqual({ok:false,error:"Invalid message"});
        expect(await readStorage()).toEqual(before);
      }
      expect(await request()).toBe(500);
      expect((await send({type:"DEACTIVATE_SCENARIO"})).ok).toBe(true);
      expect(await request()).toBe(200);
    } finally { await context.close(); }
  } finally { await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve())); }
});
