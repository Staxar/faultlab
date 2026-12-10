import {expect,it} from "vitest";
import {ResponseSamples} from "../apps/extension/src/background/response-samples";
import {isRuntimeMessage} from "../apps/extension/src/shared/messages";

it("[FL-004-01] enforces sample byte, entry and depth budgets and rejects stale async results",async()=>{
  const cache=new ResponseSamples(256,20,2);
  const add=async(id:string,body:string)=>{
    cache.begin(id,id);cache.response(id,"application/json");
    await cache.finish(id,0,async()=>({body}));
  };
  expect(isRuntimeMessage({type:"SET_SAMPLE_CAPTURE",enabled:"true"})).toBe(false);
  expect(isRuntimeMessage({type:"GET_RESPONSE_SAMPLE",requestId:"x".repeat(201)})).toBe(false);
  expect(isRuntimeMessage({type:"GET_RESPONSE_SAMPLE",requestId:"one"})).toBe(true);
  await add("off","{}");
  expect(cache.get("off")).toEqual({state:"unavailable",reason:"disabled"});
  cache.setEnabled(true);
  await add("a",'"12345678"');await add("b",'"12345678"');
  expect(cache.get("a")).toMatchObject({state:"available",bytes:10});
  await add("c",'"ééééé"');
  expect(cache.get("a")).toEqual({state:"unavailable",reason:"not-captured"});
  expect(cache.get("b")).toEqual({state:"unavailable",reason:"not-captured"});
  expect(cache.get("c")).toMatchObject({state:"available",bytes:12});
  await add("huge",JSON.stringify("é".repeat(130)));
  expect(cache.get("huge")).toMatchObject({reason:"too-large"});
  await add("deep","[".repeat(66)+"0"+"]".repeat(66));
  expect(cache.get("deep")).toMatchObject({reason:"too-deep"});
  expect(cache.get("c")).toMatchObject({reason:"not-captured"});
  cache.begin("late","late");cache.response("late","application/json");
  let release!:(v:{body:string})=>void;
  const waiting=cache.finish("late",0,()=>new Promise(resolve=>{release=resolve;}));
  cache.clear();cache.begin("late","new");cache.response("late","application/json");
  release({body:'"secret"'});await waiting;
  expect(cache.get("late")).toMatchObject({reason:"not-captured"});
  expect(cache.get("new")).toEqual({state:"pending"});
  await cache.finish("late",0,async()=>({body:"e30=",base64Encoded:true}));
  expect(cache.get("new")).toEqual({state:"available",body:"{}",bytes:2});
  cache.setEnabled(false);
  expect(cache.get("new")).toMatchObject({reason:"disabled"});
});
