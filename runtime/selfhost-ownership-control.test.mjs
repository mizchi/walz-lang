import test from 'node:test';import assert from 'node:assert/strict';import{mkdtemp,rm}from'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';import{pathToFileURL}from'node:url';
import{ownershipPrograms,ownershipInvalid}from'./selfhost-front/ownership.mjs';
import{ownershipControlPrograms,ownershipControlInvalid}from'./selfhost-front/ownership-control.mjs';import{instrument}from'./testing/memory.mjs';
for(const backend of ['core','component'])test(`${backend}: exceptional ownership source contracts`,{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'walz-own-control-'));
 try{
  const{build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');await build('examples/selfhost/portable.walz',dir);await instrument(dir,backend);
  let arena;const v=await(await import(pathToFileURL(join(dir,'index.js')))).instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const compile=s=>v.api.compileProject([{path:'main.walz',source:new TextEncoder().encode(s)}]);
  const clean=()=>{assert.equal(arena.live(),0);assert(Object.values(v.__memory()).every(x=>x===0));};
  const programs=[...ownershipControlPrograms,...ownershipPrograms.map(([n,s,e])=>['v1-through-v2-'+n,s.replace('(module','(module (tag $V2)'),e])];
  const invalid=[...ownershipControlInvalid,...ownershipInvalid.filter(([n])=>!n.includes('native-')).map(([n,s,c])=>['v1-through-v2-'+n,s.replace('(module','(module (tag $V2)'),c])];
  for(const[name,source,expected]of programs){const r=compile(source);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));assert(WebAssembly.validate(r.val),name);const{instance}=await WebAssembly.instantiate(r.val);assert.equal(instance.exports.f(),expected,name);clean();}
  for(const[name,source,code]of invalid){const r=compile(source);assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name+' '+JSON.stringify(r));clean();}
 }finally{await rm(dir,{recursive:true,force:true});}
});
