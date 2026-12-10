import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePlan,requiredChecks,verifyEvidence,unitResults,browserResults} from './gate.mjs';
import {checkSource} from './architecture.mjs';
const a={id:'FL-000',release:'0.3',title:'base',goal:'goal',scope:'scope',result:'result',review:'review',dependsOn:[],checks:[{kind:'unit',title:'base test',criterion:'behavior'}]};
const b={...a,id:'FL-001',dependsOn:['FL-000'],checks:[{kind:'browser',title:'[FL-001-01]',criterion:'behavior'}]};
const plan={schemaVersion:1,iterations:[a,b]};
const progress={schemaVersion:1,active:'FL-000',completed:[]};
test('rejects unknown dependency, duplicate ID and premature advancement',()=>{
  assert.throws(()=>validatePlan({...plan,iterations:[{...a,dependsOn:['FL-001']},b]},progress),/dependency/);
  assert.throws(()=>validatePlan({...plan,iterations:[a,a]},progress),/Duplicate/);
  assert.throws(()=>requiredChecks(plan,progress,'FL-001'),/Blocked/);
  assert.throws(()=>validatePlan(plan,{...progress,active:'FL-001'}),/blocked/);
});
test('completed evidence must be ordered and structurally valid',()=>{
  assert.throws(()=>validatePlan(plan,{...progress,completed:[{id:'FL-000'}],active:'FL-001'}),/completion/);
  const next={...progress,active:'FL-001',completed:[{id:'FL-000',sha:'a'.repeat(40),ci:'https://github.com/Staxar/faultlab/actions/runs/123',review:'fixture only'}]};
  assert.equal(requiredChecks(plan,next,'FL-001').length,2);
});
test('actual result parser rejects missing, skipped, duplicate and failed evidence',()=>{
  const units=unitResults({success:true,testResults:[{assertionResults:[{fullName:'suite > base test',status:'passed'}]}]});
  const report={suites:[{specs:[{title:'[FL-001-01] real flow',tests:[{status:'expected',results:[{status:'passed'}]}]}]}]};
  const browsers=browserResults(report);
  const checks=[...a.checks,...b.checks];
  assert.deepEqual(verifyEvidence(checks,units,browsers),[]);
  assert.notEqual(verifyEvidence(checks,units,[]).length,0);
  assert.notEqual(verifyEvidence(checks,units,[...browsers,...browsers]).length,0);
  assert.notEqual(verifyEvidence(checks,units,[{...browsers[0],passed:false}]).length,0);
  assert.throws(()=>unitResults({success:false,testResults:[]}));
  assert.equal(browserResults({suites:[{specs:[{title:'x',tests:[{status:'skipped',results:[]}]}]}]})[0].passed,false);
  assert.equal(browserResults({suites:[{specs:[{title:'x',tests:[{status:'flaky',results:[{status:'failed'},{status:'passed'}]}]}]}]})[0].passed,false);
});
test('final completion validates all prior acceptance evidence',()=>{
  const entry=id=>({id,sha:'a'.repeat(40),ci:'https://github.com/Staxar/faultlab/actions/runs/123',review:'fixture only'});
  assert.throws(()=>validatePlan(plan,{...progress,active:null,completed:[entry('FL-000')]}),/unaccepted/);
  assert.equal(requiredChecks(plan,{...progress,active:null,completed:[entry('FL-000'),entry('FL-001')]},null).length,2);
});
test('real-extension acceptance cannot be satisfied by mocked UI suite',()=>{
  const check={kind:'browser',title:'[FL-001-01]',criterion:'real',suite:'real'};
  const unit=[{title:'baseline',passed:true}];
  const browser={title:'[FL-001-01] flow',passed:true};
  assert.notEqual(verifyEvidence([check],unit,[{...browser,file:'e2e/ui.pw.ts'}]).length,0);
  assert.deepEqual(verifyEvidence([check],unit,[{...browser,file:'e2e/real-capture.pw.ts'}]),[]);
});
test('normalizes real Playwright report paths relative to testDir',()=>{
  const results=browserResults({config:{rootDir:process.cwd()+'/e2e'},suites:[{file:'network.pw.ts',specs:[{file:'network.pw.ts',title:'real flow',tests:[{status:'expected',results:[{status:'passed'}]}]}]}]});
  assert.equal(results[0].file,'e2e/network.pw.ts');
  assert.deepEqual(verifyEvidence([{kind:'browser',title:'real flow',suite:'real'}],[{title:'baseline',passed:true}],results),[]);
});
test('architecture detects actual forbidden references and allows runtime messages',()=>{
  assert.notEqual(checkSource('packages/core/src/x.ts','chrome.storage.local.get("x")').length,0);
  assert.notEqual(checkSource('packages/core/src/x.ts','import x from "../../../apps/extension/src/background"').length,0);
  assert.notEqual(checkSource('packages/core/src/x.ts','const x = globalThis.document').length,0);
  assert.notEqual(checkSource('apps/extension/src/sidepanel/x.ts','chrome["debugger"].attach()').length,0);
  assert.notEqual(checkSource('apps/extension/src/sidepanel/x.ts','import x from "../background"').length,0);
  assert.deepEqual(checkSource('apps/extension/src/sidepanel/x.ts','chrome.runtime.sendMessage({type:"GET_STATE"})'),[]);
  assert.deepEqual(checkSource('packages/core/src/x.ts','const resource = "document"; const x = {document: "value"};'),[]);
});
