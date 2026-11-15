import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {instrument} from './testing/memory.mjs';
import {resourceCorePolicy,resourceCorePrograms,resourceCoreInvalid,resourceCoreProjects} from './selfhost-front/resource-codegen.mjs';
import {exerciseResourceCore} from './testing/resource-core-host.mjs';
const bytes=s=>new TextEncoder().encode(s);
const lower=ps=>ps.map(p=>({...p,module:bytes(p.module),name:bytes(p.name),identity:bytes(p.identity)}));
for(const backend of ['core','component'])test(`${backend}: checked resource sources emit executable Core Wasm`,{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'walz-resource-codegen-'));
 try{
  const {build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');await build('tests/component-fixtures/selfhost-resource-compiler.walz',dir);await instrument(dir,backend);
  let arena;const v=await(await import(pathToFileURL(join(dir,'index.js')))).instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const clean=()=>{assert.equal(arena.live(),0);assert(Object.values(v.__memory()).every(n=>n===0));};
  const files=s=>[{path:'main.walz',source:bytes(s)}];
  const run=async(name,input,expected,caught=[])=>{
   const wide=typeof expected==='bigint',ps=resourceCorePolicy.map(p=>wide&&p.name==='read'?{...p,result:2}:p);
   const r=v.api.compileResourceProject(input,lower(ps));assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));assert(WebAssembly.validate(r.val),name);clean();
   try {await exerciseResourceCore(r.val,expected,caught);} catch(e){throw new Error(name+": "+e.message,{cause:e});}
  };
  for(const[name,source,expected,caught]of resourceCorePrograms)await run(name,files(source),expected,caught);
  for(const[name,input,expected]of resourceCoreProjects)await run(name,input.map(([path,source])=>({path,source:bytes(source)})),expected);
  for(const[name,source,code]of resourceCoreInvalid){const r=v.api.compileResourceProject(files(source),lower(resourceCorePolicy));assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name+' '+JSON.stringify(r));clean();}
  // A true Core trap is not a catchable exception. The embedding must retire
  // the failed instance's resource registry at task/store exit.
  const simple=v.api.compileResourceProject(files(resourceCorePrograms[0][1]),lower(resourceCorePolicy)).val;
  const trapBytes=Uint8Array.of(0,97,115,109,1,0,0,0,1,6,1,96,1,127,1,127,3,2,1,0,7,8,1,4,114,101,97,100,0,0,10,5,1,3,0,0,11);
  const trap=await WebAssembly.instantiate(trapBytes),live=new Set();let drops=0;
  const trapped=await WebAssembly.instantiate(simple,{files:{make:()=>{live.add(1);return 1;},read:trap.instance.exports.read,close:id=>{assert(live.delete(id));drops++;}},clock:{yield(){}}});
  assert.throws(()=>trapped.instance.exports.f(),WebAssembly.RuntimeError);assert.equal(drops,0);assert.equal(live.size,1);live.clear();clean();
  // A destructor failure while unwinding replaces the original exception;
  // outer scopes must still close, without retrying the consumed inner handle.
  const nested=v.api.compileResourceProject(files(resourceCorePrograms.find(([n])=>n==='nested-using')[1]),lower(resourceCorePolicy)).val;
  const handles=new Set(),closed=[],readError=new Error('read'),dropError=new Error('drop');let id=0;
  const unwound=await WebAssembly.instantiate(nested,{files:{make:()=>{handles.add(++id);return id;},read:()=>{throw readError;},close:n=>{assert(handles.delete(n));closed.push(n);if(n===2)throw dropError;}},clock:{yield(){}}});
  assert.throws(()=>unwound.instance.exports.f(),e=>e===dropError);assert.deepEqual(closed,[2,1]);assert.equal(handles.size,0);clean();
  const missing=v.api.compileResourceProject(files(resourceCorePrograms[0][1]),[]);assert.equal(missing.tag,'err');assert.equal(missing.val.code,228);clean();
  const asyncPolicy=resourceCorePolicy.map(p=>p.name==='read'?{...p,suspends:1}:p);const asyncResult=v.api.compileResourceProject(files(resourceCorePrograms[0][1]),lower(asyncPolicy));assert.equal(asyncResult.tag,'err');assert.equal(asyncResult.val.code,228);clean();
 }finally{await rm(dir,{recursive:true,force:true});}
});
