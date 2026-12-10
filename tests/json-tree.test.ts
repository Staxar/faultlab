import {expect,it} from "vitest";
import {selectedJsonPointer,previewJsonMutations} from "../packages/core/src/index";

it("[FL-007-01] derives escaped own-property pointers and explicit array wildcards without unsafe traversal",()=>{
  const body='{"a/b":{"~key":[{"stock":4},{"stock":9}]},"*":1,"__proto__":{"bad":1},"constructor":2,"":false}';
  const value:unknown=JSON.parse(body);
  const tokens=["a/b","~key","0","stock"];
  expect(selectedJsonPointer(value,[])).toBe("");
  expect(selectedJsonPointer(value,tokens)).toBe("/a~1b/~0key/0/stock");
  expect(selectedJsonPointer(value,tokens,true)).toBe("/a~1b/~0key/*/stock");
  expect(selectedJsonPointer(value,[""])).toBe("/");
  for(const path of [["*"],["__proto__","bad"],["constructor"],["toString"],["a/b","~key","01"],["a/b","~key","5"],["missing"]])expect(selectedJsonPointer(value,path)).toBeNull();
  const exact=previewJsonMutations(body,[{op:"set",path:selectedJsonPointer(value,tokens)!,json:"0"}]);
  expect(exact.matches).toEqual([1]);expect(JSON.parse(exact.body)["a/b"]["~key"]).toEqual([{stock:0},{stock:9}]);
  const wildcard=previewJsonMutations(body,[{op:"set",path:selectedJsonPointer(value,tokens,true)!,json:"0"}]);
  expect(wildcard.matches).toEqual([2]);expect(JSON.parse(wildcard.body)["a/b"]["~key"]).toEqual([{stock:0},{stock:0}]);
});
