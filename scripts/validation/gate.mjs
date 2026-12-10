import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {checkArchitecture} from './architecture.mjs';

export function validatePlan(plan, progress) {
  if(plan.schemaVersion!==1 || progress.schemaVersion!==1 || !Array.isArray(plan.iterations) || !Array.isArray(progress.completed)) throw Error('Invalid plan/progress schema');
  const seen=new Set(), markers=new Set();
  for(const entry of plan.iterations) {
    if(!/^FL-\d{3}$/.test(entry.id)||seen.has(entry.id)) throw Error('Duplicate or invalid iteration: '+entry.id);
    for(const key of ['release','title','goal','scope','result','review']) if(typeof entry[key]!=='string'||!entry[key].trim()) throw Error(entry.id+' missing '+key);
    if(!Array.isArray(entry.dependsOn)||new Set(entry.dependsOn).size!==entry.dependsOn.length||entry.dependsOn.some(d=>!seen.has(d))) throw Error(entry.id+' has missing, circular or forward dependency');
    if(!Array.isArray(entry.checks)||!entry.checks.length) throw Error(entry.id+' has no acceptance checks');
    for(const c of entry.checks) {
      if(!['unit','browser'].includes(c.kind)||typeof c.title!=='string'||!c.title.trim()||typeof c.criterion!=='string'||!c.criterion.trim()||markers.has(c.title)) throw Error(entry.id+' invalid/duplicate acceptance check');
      if(entry.id!=='FL-000'&&!new RegExp('^\\['+entry.id+'-\\d{2}\\]$').test(c.title)) throw Error(entry.id+' invalid acceptance marker');
      if(c.suite!==undefined&&(c.kind!=='browser'||c.suite!=='real')) throw Error(entry.id+' invalid suite restriction');
      markers.add(c.title);
    }
    seen.add(entry.id);
  }
  const byId=new Map(plan.iterations.map(x=>[x.id,x]));
  const done=new Set();
  for(const e of progress.completed) {
    if(!byId.has(e.id)||done.has(e.id)||byId.get(e.id).dependsOn.some(d=>!done.has(d))||!(/^[a-f0-9]{40}$/.test(e.sha??''))||!(/^https:\/\/github\.com\/Staxar\/faultlab\/actions\/runs\/\d+$/.test(e.ci??''))||typeof e.review!=='string'||!e.review.trim()) throw Error('Invalid completion evidence: '+e.id);
    done.add(e.id);
  }
  if(progress.active===null){
    if(done.size!==byId.size) throw Error('Cannot finish with unaccepted milestones');
  }else if(!byId.has(progress.active)||done.has(progress.active)||byId.get(progress.active).dependsOn.some(d=>!done.has(d))) throw Error('Active milestone missing, already complete, or blocked');
  return {byId,done};
}
export function requiredChecks(plan, progress, target) {
  const {byId,done}=validatePlan(plan,progress);
  if(target===null&&progress.active===null) return [...done].flatMap(id=>byId.get(id).checks);
  const entry=byId.get(target);
  if(!entry||entry.dependsOn.some(d=>!done.has(d))) throw Error('Blocked or unknown iteration: '+target);
  if(target!==progress.active&&!done.has(target)) throw Error('Iteration is not active: '+target);
  return [...new Set([...done,progress.active,target])].filter(Boolean).flatMap(id=>byId.get(id).checks);
}
export function unitResults(report) {
  if(report.success!==true || !Array.isArray(report.testResults)) throw Error('Missing or unsuccessful Vitest report');
  return report.testResults.flatMap(file=>(file.assertionResults??[]).map(t=>({title:t.fullName??t.title,passed:t.status==='passed'})));
}
export function browserResults(report) {
  if(!Array.isArray(report.suites)||report.errors?.length) throw Error('Missing or erroneous Playwright report');
  const out=[];
  // Playwright's JSON reporter uses paths relative to config.rootDir (testDir).
  function normalizeFile(file) {
    if(typeof file!=='string') return undefined;
    const value=file.replaceAll('\\\\','/');
    if(path.isAbsolute(value)) return path.relative(process.cwd(),value).replaceAll('\\\\','/');
    if(value.startsWith('e2e/')) return value;
    const root=report.config?.rootDir;
    if(typeof root==='string') return path.relative(process.cwd(),path.resolve(root,value)).replaceAll('\\\\','/');
    // Older reports may omit config.rootDir; the checked-in config uses e2e.
    return path.posix.normalize('e2e/'+value);
  }
  function walk(s) {
    for(const spec of s.specs??[]) for(const t of spec.tests??[]) out.push({title:spec.title,file:normalizeFile(spec.file??s.file),passed:t.status==='expected'&&Array.isArray(t.results)&&t.results.length===1&&t.results[0].status==='passed'});
    for(const child of s.suites??[]) walk(child);
  }
  for(const s of report.suites) walk(s);
  return out;
}
export function verifyEvidence(checks, unit, browser) {
  const errors=[];
  for(const [kind,results] of [['unit',unit],['browser',browser]]) {
    if(!results.length) errors.push('No '+kind+' tests executed');
    for(const t of results) if(!t.passed) errors.push(kind+' not passed: '+t.title);
  }
  for(const c of checks) {
    const matches=(c.kind==='unit'?unit:browser).filter(t=>typeof t.title==='string'&&(c.title.startsWith('[')?t.title.includes(c.title):t.title===c.title||t.title.endsWith(' '+c.title)||t.title.endsWith(' > '+c.title)));
    if(matches.length!==1||!matches[0].passed) errors.push(c.kind+' evidence missing, duplicate or not passed: '+c.title);
    else if(c.suite==='real'&&!/(^|\/)e2e\/(network|extension|real-[^/]+)\.pw\.ts$/.test(matches[0].file??'')) errors.push('Real Chromium evidence must live in a real-extension suite: '+c.title+' (reported file: '+(matches[0].file??'unavailable')+')');
  }
  return errors;
}
const load=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const run=(cmd,args)=>{
  console.log('> '+cmd+' '+args.join(' '));
  const result=spawnSync(cmd,args,{stdio:'inherit',shell:process.platform==='win32'});
  if(result.error) throw result.error;
  if(result.status!==0) throw Error(cmd+' exited '+result.status);
};
function failOn(errors){if(errors.length)throw Error(errors.join('\n'));}
function main(){
  const [mode='iteration',id]=process.argv.slice(2);
  if(mode==='architecture'){failOn(checkArchitecture()); console.log('Architecture boundaries passed');return;}
  const plan=load('docs/iterations.json'),progress=load('docs/progress.json');
  validatePlan(plan,progress);
  if(mode==='plan'){console.log('Plan valid: '+plan.iterations.length+' iterations; active '+progress.active);return;}
  if(mode!=='iteration')throw Error('Use plan, architecture or iteration [FL-xxx]');
  const target=id??progress.active;
  const checks=requiredChecks(plan,progress,target);
  failOn(checkArchitecture());
  run(process.execPath,['--test','scripts/validation/validation.node.mjs']);
  run('pnpm',['typecheck']);
  // FL-001 introduces these scripts; once selected, their absence is a real gate failure.
  if(checks.some(c=>c.title.startsWith('[FL-001-'))){
    run('pnpm',['lint']);
    run('pnpm',['typecheck:tests']);
  }
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'faultlab-validation-'));
  try{
    const vitest=path.join(tmp,'vitest.json');
    run('pnpm',['exec','vitest','run','--reporter=default','--reporter=json','--outputFile='+vitest]);
    run('pnpm',['build']);
    const playwright='test-results/results.json';
    fs.rmSync(playwright,{force:true});
    run('pnpm',['exec','playwright','test']);
    const unit=unitResults(load(vitest)),browser=browserResults(load(playwright));
    failOn(verifyEvidence(checks,unit,browser));
    console.log('PASS '+target+': '+unit.length+' Vitest, '+browser.length+' Playwright, '+checks.length+' required acceptance checks. Manual review and exact-head CI still required.');
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  try{main();}catch(e){console.error(e.message);process.exitCode=1;}
}
