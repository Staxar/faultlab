import {expect,it} from "vitest";
import {RuleFeedbackStore} from "../apps/extension/src/background/rule-feedback";
import {overlappingRules} from "../apps/extension/src/shared/rule-overlap";
import {isRuntimeMessage} from "../apps/extension/src/shared/messages";
import type {FaultRule} from "../packages/core/src/index";

it("[FL-009-01] records matching, unchanged, limit, errors and success independently and resets activation",()=>{
  const make=(id:string):FaultRule=>({id,name:id,enabled:true,matcher:{urlEndpoint:"https://example.test/api",methods:["GET"]},action:{type:"mutate",probability:1,mutations:[{op:"set",path:"/value",json:"0"}]}});
  const first=make("first"),second=make("second"),store=new RuleFeedbackStore();
  const context={url:"https://example.test/api?token=private",method:"GET"};
  store.reset([first,second]);
  expect(store.select([first,second],context,true,()=>true)).toBe(first);
  store.finish(first.id,"skipped","unchanged");
  expect(store.select([first,second],context,true,()=>true)).toBe(first);
  store.finish(first.id,"errors","fulfill-failed");
  expect(store.snapshot("scenario").rules[0]).toMatchObject({matched:2,applied:0,skipped:1,errors:1,reasons:{unchanged:1,"fulfill-failed":1}});
  expect(store.select([first,second],context,true,()=>true)).toBe(first);
  store.finish(first.id,"applied");
  expect(store.select([first,second],context,true,r=>r.id!==first.id)).toBe(second);
  store.finish(second.id,"applied");
  expect(store.snapshot("scenario").rules[0]).toMatchObject({matched:4,applied:1,skipped:2,errors:1,reasons:{limit:1}});
  expect(store.snapshot("scenario").rules[1]).toMatchObject({matched:4,applied:1,skipped:3,reasons:{shadowed:3}});
  expect(JSON.stringify(store.snapshot("scenario"))).not.toContain("private");
  expect(overlappingRules([first,second])).toEqual([["first","second"]]);
  expect(overlappingRules([first,{...second,matcher:{methods:["POST"]}}])).toEqual([]);
  expect(isRuntimeMessage({type:"GET_RULE_FEEDBACK"})).toBe(true);
  expect(isRuntimeMessage({type:"GET_RULE_FEEDBACK",url:"private"})).toBe(false);
  store.reset([first,second]);expect(store.snapshot("scenario").rules[0]).toMatchObject({matched:0,applied:0,skipped:0,errors:0,reasons:{}});
});
