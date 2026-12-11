import {expect,it} from "vitest";
import {RequestMetadata} from "../apps/extension/src/background/request-metadata";
import {matchesRule,type FaultRule} from "../packages/core/src/index";

it("correlates recorder and interception metadata without broadening the selected rule",()=>{
  const tracker=new RequestMetadata(2);
  const event={requestId:"a",type:"Fetch",request:{url:"https://example.test/graphql",method:"POST",postData:'{"operationName":"Products","variables":{"secret":"never-retain"}}'}};
  const paused={networkId:"a",resourceType:"XHR",request:{url:event.request.url,method:"POST"}};
  const rule:FaultRule={id:"r",name:"Selected API",enabled:true,matcher:{urlEndpoint:event.request.url,methods:["POST"],resourceTypes:["fetch"],graphqlOperationName:"Products"},action:{type:"mutate",probability:1,mutations:[{op:"set",path:"/stock",json:"0"}]}};
  tracker.observe(event);
  expect(tracker.resolve(paused)).toEqual({url:event.request.url,method:"POST",resourceType:"fetch",graphqlOperationName:"Products"});
  expect(matchesRule(rule,tracker.resolve(paused))).toBe(true);
  expect(matchesRule(rule,tracker.resolve({...paused,request:{...paused.request,postData:'{"operationName":"Other"}'}}))).toBe(false);
  expect(matchesRule(rule,tracker.resolve({...paused,request:{...paused.request,url:"https://example.test/other"}}))).toBe(false);
  expect(matchesRule(rule,tracker.resolve({...paused,request:{...paused.request,method:"GET"}}))).toBe(false);
  tracker.observe({...event,type:"XHR",request:{...event.request,postData:'{"operationName":"Products"}'}});
  expect(matchesRule(rule,tracker.resolve(paused))).toBe(false);
  tracker.observe(event);tracker.finish("a");
  expect(matchesRule(rule,tracker.resolve(paused))).toBe(false);
  tracker.observe(event);tracker.observe({...event,request:{url:"data:text/plain,x",method:"GET"}});
  expect(matchesRule(rule,tracker.resolve(paused))).toBe(false);
  tracker.observe(event);tracker.observe({...event,requestId:"b"});tracker.observe({...event,requestId:"c"});
  expect(matchesRule(rule,tracker.resolve(paused))).toBe(false);
  tracker.observe(event);tracker.clear();expect(matchesRule(rule,tracker.resolve(paused))).toBe(false);
});
