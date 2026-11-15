import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {instrument} from './testing/memory.mjs';import {resourceLoanOracle} from './testing/resource-loan-oracle.mjs';
import {resourceSourcePolicy,resourceSourcePrograms,resourceSourceInvalid,resourceSourceProjects,resourceSourceProjectInvalid} from './selfhost-front/resource-source.mjs';
import {resourceExceptionalPrograms,resourceExceptionalInvalid,resourceExceptionalProjects,resourceNativeWitnesses} from './selfhost-front/resource-exceptions.mjs';
import {resourceHostPrograms,resourceHostInvalid,resourceHostContractInvalid,resourceHostProjects,resourceHostCanonical,nativeHostContracts} from './selfhost-front/resource-hosts.mjs';
const bytes=s=>new TextEncoder().encode(s);
const lower=xs=>xs.map(x=>({...x,module:bytes(x.module),name:bytes(x.name),identity:bytes(x.identity)}));
const policy=lower(resourceSourcePolicy);
for(const backend of ['core','component'])test(`${backend}: typed source resource contracts`,{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'walz-resource-source-'));
 try{
  const{build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');await build('tests/component-fixtures/selfhost-resource-source.walz',dir);await instrument(dir,backend);
  let arena;const v=await(await import(pathToFileURL(join(dir,'index.js')))).instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const clean=()=>{assert.equal(arena.live(),0);assert(Object.values(v.__memory()).every(n=>n===0));};
  const traces=[];
  assert.equal(typeof v.api.checkHosts,'function','explicit checked host protocol API');
  const hosts=xs=>xs.map(x=>({...x,module:bytes(x.module),name:bytes(x.name)}));
  for(const[name,source,contracts,expected]of resourceHostPrograms){const r=v.api.checkHosts(bytes(source),policy,hosts(contracts));assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));const completions=[...new Set(r.val.paths.filter(p=>new TextDecoder().decode(p.function)==='$main').map(p=>p.completion))].sort();assert.deepEqual(completions,expected,name+' completion');if(name==='native-return-race')for(const p of r.val.paths){assert.equal(p.events.filter(e=>e.op===8).length,1);assert(!p.events.some(e=>e.op===10));}traces.push(...r.val.paths.map(p=>({version:2,events:p.events,outputs:p.outputs})));clean();}
  for(const[name,source,contracts,code]of resourceHostInvalid){const r=v.api.checkHosts(bytes(source),policy,hosts(contracts));assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name+' '+JSON.stringify(r));clean();}
  for(const[name,contracts,code]of resourceHostContractInvalid){const r=v.api.checkHosts(bytes(resourceSourcePrograms[0][1]),policy,hosts(contracts));assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name+' '+JSON.stringify(r));clean();}
  for(const[name,source]of resourceSourcePrograms){const r=v.api.check(bytes(source),policy);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));assert(r.val.paths.length>0);if(name.startsWith('owned-')){const helper=r.val.paths.filter(p=>['$new','$id'].includes(new TextDecoder().decode(p.function)));assert(helper.length>0,name);assert(helper.every(p=>p.outputs.length===1),name+' must transfer an owner');}traces.push(...r.val.paths.map(x=>({version:2,events:x.events,outputs:x.outputs})));clean();}
  for(const[name,source,expected]of resourceExceptionalPrograms){const r=v.api.check(bytes(source),policy);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));const completions=[...new Set(r.val.paths.filter(p=>new TextDecoder().decode(p.function)==='$main').map(p=>p.exception>=0))].sort();assert.deepEqual(completions,expected,name+' completion');if(source.includes('(@using'))assert(r.val.paths.some(p=>p.events.some(e=>e.op===14)),name+' exceptional call event');traces.push(...r.val.paths.map(p=>({version:2,events:p.events,outputs:p.outputs})));clean();}
  const{resourcePoliciesFromBindings}=await import('./selfhost/resource-policy.mjs');
  const native=await readFile('tests/component-fixtures/selfhost-resource-source-native.walz');
  const binding=resourcePoliciesFromBindings(JSON.parse(await readFile('tests/component-fixtures/native-borrows.json')));
  const nativeResult=v.api.check(native,lower(binding));assert.equal(nativeResult.tag,'ok',JSON.stringify(nativeResult));traces.push(...nativeResult.val.paths.map(x=>({version:2,events:x.events,outputs:x.outputs})));clean();

  for(const[name,source,code]of [...resourceSourceInvalid,...resourceExceptionalInvalid]){const r=v.api.check(bytes(source),policy);assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name+' '+JSON.stringify(r));assert(r.val.end>=r.val.start);clean();}
  const project=files=>files.map(([path,source])=>({path,source:bytes(source)}));
  for(const[name,files,contracts]of resourceHostProjects){const r=v.api.checkProjectHosts(project(files),policy,hosts(contracts));assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));assert(r.val.paths.some(p=>p.completion===(name.includes('cancel')?3:2)),name+' host outcome survives linking');traces.push(...r.val.paths.map(p=>({version:2,events:p.events,outputs:p.outputs})));clean();}
  for(const[mode,path,accepted]of resourceHostCanonical){const r=v.api.checkHosts(bytes(resourceSourcePrograms[0][1]),policy,hosts([{...nativeHostContracts[0],paths:[path]}]));assert.equal(r.tag,accepted?'ok':'err','canonical host mode '+mode);clean();}
  const sync=policy.map(p=>new TextDecoder().decode(p.name)==='read'?{...p,suspends:0}:p);
  const syncResult=v.api.checkHosts(bytes(resourceSourcePrograms[0][1]),sync,hosts(nativeHostContracts));assert.equal(syncResult.tag,'err');assert.equal(syncResult.val.code,228);clean();
  for(const[name,files]of [...resourceSourceProjects,...resourceExceptionalProjects]){const r=v.api.checkProject(project(files),policy);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));traces.push(...r.val.paths.map(x=>({version:2,events:x.events,outputs:x.outputs})));for(const p of r.val.paths){assert.equal(p.files.length,p.events.length);assert(p.files.every(i=>i>=0&&i<files.length));}clean();}
  for(const[name,files,code]of resourceSourceProjectInvalid){const r=v.api.checkProject(project(files),policy);assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name+' '+JSON.stringify(r));if(name==='library-owned-leak'||name==='library-unknown-local')assert.equal(r.val.file,1);if(name==='library-unknown-local')assert.equal(new TextDecoder().decode(bytes(files[1][1]).subarray(r.val.start,r.val.end)),'$missing');clean();}
  const diagnostic=v.api.check(bytes(';; 日本語の位置\n'+resourceSourceInvalid.find(x=>x[0]==='unknown-local')[1]),policy);
  assert.equal(diagnostic.tag,'err');assert.equal(diagnostic.val.code,112);
  assert.equal(new TextDecoder().decode(bytes(';; 日本語の位置\n'+resourceSourceInvalid.find(x=>x[0]==='unknown-local')[1]).subarray(diagnostic.val.start,diagnostic.val.end)),'$missing');clean();

  for(const patch of [
   xs=>xs.map(x=>x.name==='read'?{...x,identity:'wrong-resource'}:x),
   xs=>[...xs,xs[0]],
   xs=>xs.filter(x=>x.operation!==3),
   xs=>xs.map(x=>x.operation===3?{...x,suspends:1}:x),
   xs=>xs.map(x=>x.operation===1?{...x,result:1}:x),
  ]){
   const r=v.api.check(bytes(resourceSourcePrograms[0][1]),lower(patch(resourceSourcePolicy)));assert.equal(r.tag,'err');assert.equal(r.val.code,228);clean();
  }

  let branch='(nop)';for(let i=0;i<8;i++)branch=`(if 1 (then ${branch}) (else ${branch}))`;
  const excessive=resourceSourcePrograms[0][1].replace('(call $read $f))','(block (result i32) '+branch+' 42))');
  const limited=v.api.check(bytes(excessive),policy);assert.equal(limited.tag,'err');assert.equal(limited.val.code,150);clean();
  const catchBudget=resourceExceptionalPrograms.find(p=>p[0]==='using-caught-throw')[1]
   .replace('(tag $Failure)',Array.from({length:256},(_,i)=>`(tag $T${i})`).join(' ')+' (tag $Failure)')
   .replace('(catch $Failure $caught)','(catch $Failure $caught)'.repeat(4096));
  const catchLimited=v.api.check(bytes(catchBudget),policy);assert.equal(catchLimited.tag,'err');assert.equal(catchLimited.val.code,150);clean();

  assert((await resourceLoanOracle(traces)).every(Boolean));

 }finally{await rm(dir,{recursive:true,force:true});}
});

test('the source subset agrees with the production Rust resource checker',{timeout:120000},async()=>{
 const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
 const {writeFile,mkdir}=await import('node:fs/promises'),{resolve}=await import('node:path'),exec=promisify(execFile);
 const dir=await mkdtemp(join(tmpdir(),'walz-resource-rust-'));
 const shape=(mode,key)=>mode===3?`(resource ${key})`:mode===4?`(borrow ${key})`:['unit','i32','i64'][mode];
 try{
  const manifest={imports:resourceSourcePolicy.map(p=>({module:p.module,name:p.name,params:p.params.map(m=>shape(m,p.identity)),result:shape(p.result,p.identity),suspends:!!p.suspends,capability:'resource-source-test',...(p.operation===3?{resource:{kind:p.identity,operation:'close'}}:{})}))};
  const path=join(dir,'main.walz'),bindings=join(dir,'bindings.json');await writeFile(bindings,JSON.stringify(manifest));
  await exec('cargo',['build','--locked','--quiet']);const cli=resolve('target/debug/walz');
  for(const[name,source]of resourceSourcePrograms){await writeFile(path,source);await assert.doesNotReject(exec(cli,['check',path,'--bindings',bindings]),name);}
  const writeProject=async(name,files)=>{const root=join(dir,name);await mkdir(root);for(const[file,source]of files)await writeFile(join(root,file),source);return join(root,files[0][0]);};
  for(const[name,files]of resourceSourceProjects){const entry=await writeProject(name,files);await assert.doesNotReject(exec(cli,['check',entry,'--bindings',bindings]),name);}
  for(const[name,files]of resourceSourceProjectInvalid){if(name==='library-duplicate-path')continue;const entry=await writeProject(name,files);await assert.rejects(exec(cli,['check',entry,'--bindings',bindings]),undefined,name);}
  const shared=new Set(['leaked-owner','double-move','borrow-close','borrow-return','borrow-storage','raw-destructor','wrong-argument-type','wrong-result-type','unknown-local','effect-pure','effect-missing-suspend','branch-leak','using-owned-result']);
  for(const[name,source]of resourceSourceInvalid){if(!shared.has(name))continue;await writeFile(path,source);await assert.rejects(exec(cli,['check',path,'--bindings',bindings]),undefined,name);}
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('resource exception control witnesses agree with wat/wasmparser and native execution',{timeout:120000},async()=>{
 const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
 const {writeFile}=await import('node:fs/promises'),exec=promisify(execFile);
 const dir=await mkdtemp(join(tmpdir(),'walz-resource-exception-reference-'));
 try{
  const input=join(dir,'main.wat'),output=join(dir,'module.wasm');
  for(const[name,source,accepted,expected]of resourceNativeWitnesses){
   await writeFile(input,source);
   const compile=()=>exec('cargo',['run','--locked','--quiet','--example','selfhost-reference','--',input,output]);
   if(!accepted){await assert.rejects(compile(),undefined,name);continue;}
   await compile();const {instance}=await WebAssembly.instantiate(await readFile(output));
   if(expected==='throw')assert.throws(()=>instance.exports.f(),e=>e instanceof WebAssembly.Exception&&e.is(instance.exports.error),name);
   else assert.equal(instance.exports.f(),expected,name);
  }
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('host protocol templates agree with Canonical ABI cancellation witnesses',{timeout:60000},async()=>{
 const {buildCanonicalBorrows}=await import('./testing/canonical-borrows.mjs');
 const dir=await mkdtemp(join(tmpdir(),'walz-host-canonical-'));
 try{
  await buildCanonicalBorrows(dir);const {instantiate}=await import(pathToFileURL(join(dir,'native.js')));
  for(const[mode,,accepted]of resourceHostCanonical){
   let closed=0;class Resource1{constructor(n){assert.equal(n,7);}[Symbol.dispose](){closed++;}}
   const c=await instantiate(async name=>WebAssembly.compile(await readFile(join(dir,name))),{host:{Resource1}});
   if(accepted){await c.run(mode);assert.equal(closed,1,'mode '+mode);}
   else{await assert.rejects(c.run(mode),[3,6].includes(mode)?/owned resource while borrowed/:/borrow handles still remain/);assert.equal(closed,0,'trapped mode '+mode);}
  }
 }finally{await rm(dir,{recursive:true,force:true});}
});
