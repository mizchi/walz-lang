import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {instrument} from './testing/memory.mjs';
import {importPrograms,importInvalid,importHost,importProjects} from './selfhost-front/imports.mjs';
const bytes=s=>new TextEncoder().encode(s);
for(const backend of ['core','component'])test(`${backend}: checked Core function imports`,{timeout:180000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'walz-selfhost-imports-'));
 try{
  const {build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');
  await build('examples/selfhost/portable.walz',directory);await instrument(directory,backend);
  let arena;const value=await (await import(pathToFileURL(join(directory,'index.js')))).instantiate({instantiateCore:async(m,imports)=>{
    const instance=await WebAssembly.instantiate(m,imports);if(instance.exports.live)arena=instance.exports;return instance;
  }});
  const clean=()=>{assert.equal(arena.live(),0);assert(Object.values(value.__memory()).every(n=>n===0));};
  for(const[name,source,expected]of importPrograms){
   for(const result of [value.api.compile(bytes(source)),value.api.compileProject([{path:'main.walz',source:bytes(source)}])]){
    assert.equal(result.tag,'ok',name+' '+JSON.stringify(result));assert(WebAssembly.validate(result.val));
    const module=await WebAssembly.compile(result.val);assert(WebAssembly.Module.imports(module).every(x=>x.kind==='function'));
    const instance=await WebAssembly.instantiate(module,importHost());assert.equal(instance.exports.f(),expected,name);clean();
   }
  }
  for(const[name,files,expected,imports]of importProjects){
   const r=value.api.compileProject(files.map(([path,source])=>({path,source:bytes(source)})));assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));
   const module=await WebAssembly.compile(r.val);assert.equal(WebAssembly.Module.imports(module).length,imports);
   const instance=await WebAssembly.instantiate(module,importHost());assert.equal(instance.exports.f(),expected,name);clean();
  }
  const sample=value.api.compile(bytes(importPrograms[0][1]));assert.equal(sample.tag,'ok');
  const thrown=new Error('host failure'),throwing=importHost();throwing.h.inc=()=>{throw thrown;};
  const {instance:failed}=await WebAssembly.instantiate(sample.val,throwing);
  assert.throws(()=>failed.exports.f(),error=>error===thrown);clean();
  await assert.rejects(WebAssembly.instantiate(sample.val,{}));clean();
  for(const[name,source,code,projectCode=code]of importInvalid){
   for(const [result,expected] of [[value.api.compile(bytes(source)),code],[value.api.compileProject([{path:'main.walz',source:bytes(source)}]),projectCode]]){
    assert.equal(result.tag,'err',name);assert.equal(result.val.code,expected,name+' '+JSON.stringify(result));clean();
   }
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});

for(const backend of ['core','component'])test(`${backend}: untrusted import IR cannot hide guest bodies`,{timeout:180000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'walz-import-ir-'));
 try{
  const {build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');
  await build('tests/component-fixtures/selfhost-imports.walz',directory);await instrument(directory,backend);
  const value=await (await import(pathToFileURL(join(directory,'index.js')))).instantiate();
  const descriptor={module:bytes('h'),name:bytes('inc')};
  const valid=value.api.validate([descriptor],[127],[],127,[]);assert.equal(valid.tag,'ok');
  assert(WebAssembly.validate(valid.val));const {instance}=await WebAssembly.instantiate(valid.val,importHost());assert.equal(instance.exports.f(41),42);
  const cases=[
   [[descriptor,descriptor],[127],[],127,[],228],
   [[descriptor],[128],[],127,[],104],
   [[descriptor],[127],[127],127,[],228],
   [[descriptor],[127],[],127,[{op:65,immediate:1n,start:0,end:1}],228],
   [[{module:new Uint8Array([255]),name:bytes('inc')}],[127],[],127,[],108],
  ];
  for(const[imports,params,locals,result,body,code]of cases){
   const r=value.api.validate(imports,params,locals,result,body);assert.equal(r.tag,'err');assert.equal(r.val.code,code);
   assert(Object.values(value.__memory()).every(n=>n===0));
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('Core import behavior agrees with independent Rust references',{timeout:120000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'walz-import-reference-')),exec=promisify(execFile);
 try{
  const path=join(directory,'main.walz'),binary=join(directory,'module.wasm');
  for(const[name,source,expected]of importPrograms){
   // Core fixtures permit bare numbers; the independent WAT reader requires
   // explicit constants and canonical inline clause order. The typed shorthand
   // fixture needs a named parameter.
   const native=source.replace('(call $inc 41)','(call $inc (i32.const 41))')
     .replace('(call 0 0)','(call 0 (i32.const 0))').replace('(call $a 40)','(call $a (i32.const 40))')
     .replace('(struct.new $R 42)','(struct.new $R (i32.const 42))')
     .replace('(import "h" "answer") (export "f")','(export "f") (import "h" "answer")');
   await writeFile(path,source.includes('(@let')?source.replace('(param i32)','(param $input i32)'):native);
   await exec('cargo',source.includes('(@let')
     ?['run','--locked','--quiet','--','build',path,'--target','core','-o',binary]
     :['run','--locked','--quiet','--example','selfhost-reference','--',path,binary]);
   const wasm=await readFile(binary);assert(WebAssembly.validate(wasm),name);
   const {instance}=await WebAssembly.instantiate(wasm,importHost());assert.equal(instance.exports.f(),expected,name);
  }
  for(const[name,source]of importInvalid){
   if(['core-import-owned-boundary','core-import-memory'].includes(name))continue;
   await writeFile(path,source.replace('(func (@effect','(func $entry (@effect').replace('(func (call','(func $entry (call'));
   const command=source.includes('(@')?['run','--locked','--quiet','--','check',path]
     :['run','--locked','--quiet','--example','selfhost-reference','--',path,binary];
   await assert.rejects(exec('cargo',command),undefined,name);
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});
