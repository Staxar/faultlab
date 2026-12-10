import {expect,it} from "vitest";
import type {RecordedRequest} from "../packages/core/src/index";
import {groupRequests,filterRequests,defaultFilters} from "../apps/extension/src/sidepanel/explorer-model";

it("[FL-006-01] groups exact endpoint, method and operation while retaining instance identity and filtering",()=>{
  const requests:RecordedRequest[]=[
    {id:"a",url:"https://example.test/graphql?page=1",method:"POST",graphqlOperationName:"One",resourceType:"fetch",status:200,durationMs:12},
    {id:"b",url:"https://example.test/graphql?page=2",method:"POST",graphqlOperationName:"Two",resourceType:"xhr",status:503,durationMs:20},
    {id:"c",url:"https://example.test/graphql",method:"post",graphqlOperationName:"One",resourceType:"fetch",status:201},
    {id:"d",url:"https://example.test/graphql",method:"GET",resourceType:"document"},
    {id:"e",url:"https://other.test/graphql",method:"POST",graphqlOperationName:"One",resourceType:"fetch",status:200},
  ];
  const groups=groupRequests(requests);
  expect(groups.map(g=>g.requests.map(r=>r.id))).toEqual([["a","c"],["b"],["d"],["e"]]);
  expect(groups[0].endpoint).toBe("https://example.test/graphql");
  expect(groups[0].requests[1].status).toBe(201);
  expect(filterRequests(requests,{...defaultFilters,query:"two",status:"5xx",resource:"api"}).map(r=>r.id)).toEqual(["b"]);
  expect(filterRequests(requests,{...defaultFilters,method:"GET",status:"unknown"}).map(r=>r.id)).toEqual(["d"]);
  expect(filterRequests(requests,{...defaultFilters,resource:"api"}).map(r=>r.id)).toEqual(["a","b","c","e"]);
  expect(filterRequests(requests,{...defaultFilters,query:"page=1"})).toEqual([]);
  expect(filterRequests(requests,{...defaultFilters,query:"missing"})).toEqual([]);
  expect(requests.map(r=>r.id)).toEqual(["a","b","c","d","e"]);
});
