import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {instrument} from './testing/memory.mjs';
import {exceptionPrograms,exceptionInvalid,exceptionProjects} from './selfhost-front/exceptions.mjs';
const bytes=s=>new TextEncoder().encode(s);
for(const backend of ['core','component'])test(`${backend}: native exception types, tags and control`,{timeout:180000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'walz-selfhost-exceptions-'));
 try{
  const {build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');
  await build('examples/selfhost/portable.walz',directory);await instrument(directory,backend);
  let arena;const value=await (await import(pathToFileURL(join(directory,'index.js')))).instantiate({instantiateCore:async(m,imports)=>{const instance=await WebAssembly.instantiate(m,imports);if(instance.exports.live)arena=instance.exports;return instance;}});
  const files=s=>[{path:'main.walz',source:bytes(s)}];
  for(const[name,source,expected]of exceptionPrograms){
   for(const r of [value.api.compile(bytes(source)),value.api.compileProject(files(source))]){
    assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));assert(WebAssembly.validate(r.val),name);
    const {instance}=await WebAssembly.instantiate(r.val);
    if(expected==='trap')assert.throws(()=>instance.exports.f(),WebAssembly.RuntimeError,name);
    else assert.equal(instance.exports.f(),expected,name);
   }
   assert.equal(arena.live(),0);assert(Object.values(value.__memory()).every(n=>n===0));
  }
  for(const[name,input,expected]of exceptionProjects){
   const r=value.api.compileProject(input.map(([path,source])=>({path,source:bytes(source)})));
   assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));const {instance}=await WebAssembly.instantiate(r.val);assert.equal(instance.exports.f(),expected);
  }
  const compile=source=>{const r=value.api.compileProject(files(source));assert.equal(r.tag,'ok',JSON.stringify(r));return r.val;};
  const unhandled=await WebAssembly.instantiate(compile('(module (tag $E (export "error") (param i32 i64)) (func $f (export "f") (throw $E 42 (i64.const 7))))'));
  assert.throws(()=>unhandled.instance.exports.f(),error=>error instanceof WebAssembly.Exception&&error.is(unhandled.instance.exports.error)&&error.getArg(unhandled.instance.exports.error,0)===42&&error.getArg(unhandled.instance.exports.error,1)===7n);
  const foreign={message:'host exception'},host={h:{fail:()=>{throw foreign;}}};
  const caught=await WebAssembly.instantiate(compile('(module (import "h" "fail" (func $host (result i32))) (func $f (export "f") (result i32) (block (result i32) (block $done (try_table (catch_all $done) (drop (call $host)))) 42)))'),host);
  assert.equal(caught.instance.exports.f(),42);
  const rethrown=await WebAssembly.instantiate(compile('(module (import "h" "fail" (func $host (result i32))) (func $f (export "f") (throw_ref (block $exn (result (ref exn)) (try_table (result (ref exn)) (catch_all_ref $exn) (drop (call $host)) (unreachable))))))'),host);
  assert.throws(()=>rethrown.instance.exports.f(),error=>error===foreign);
  for(const[name,source,code,projectCode=code]of exceptionInvalid){
   for(const[r,expected]of [[value.api.compile(bytes(source)),code],[value.api.compileProject(files(source)),projectCode]]){
    assert.equal(r.tag,'err',name+' '+JSON.stringify(r));assert.equal(r.val.code,expected,name+' '+JSON.stringify(r));
   }
   assert.equal(arena.live(),0);assert(Object.values(value.__memory()).every(n=>n===0));
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('native EH fixtures agree with wat/wasmparser and Wasm execution',{timeout:120000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'walz-eh-reference-')),exec=promisify(execFile);
 try{
  for(const[name,source,expected]of exceptionPrograms){
   if(source.includes('(@let')||source.includes('(@type.params'))continue;
   const input=join(directory,'main.wat'),output=join(directory,'module.wasm');await writeFile(input,source);
   await exec('cargo',['run','--locked','--quiet','--example','selfhost-reference','--',input,output]);
   const {instance}=await WebAssembly.instantiate(await readFile(output));
   if(expected==='trap')assert.throws(()=>instance.exports.f(),WebAssembly.RuntimeError,name);
   else assert.equal(instance.exports.f(),expected,name);
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});
for(const backend of ['core','component'])test(`${backend}: forged exception IR is independently rejected`,{timeout:180000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'walz-exception-ir-'));
 try{
  const {build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');
  await build('tests/component-fixtures/selfhost-exceptions.walz',directory);await instrument(directory,backend);
  const value=await (await import(pathToFileURL(join(directory,'index.js')))).instantiate();
  const op=(op,immediate=0)=>({op,immediate:BigInt(immediate),start:0,end:1});
  const tags=[{params:[127],start:0,end:1}],clause={kind:0,tag:0,target:0,start:0,end:1};
  const table={result:127,clauses:[clause],start:0,end:1},body=[op(31),op(65,42),op(8),op(11)];
  const valid=value.api.validate(tags,[table],127,body,[]);assert.equal(valid.tag,'ok',JSON.stringify(valid));
  assert(WebAssembly.validate(valid.val));const {instance}=await WebAssembly.instantiate(valid.val);assert.equal(instance.exports.f(),42);
  const cases=[
   [tags,[{...table,clauses:[{...clause,target:1}]}],127,body,[],112],
   [tags,[{...table,clauses:[{...clause,kind:4}]}],127,body,[],229],
   [tags,[{...table,clauses:[{...clause,tag:1}]}],127,body,[],230],
   [tags,[{...table,clauses:[{...clause,kind:2,tag:0}]}],127,body,[],229],
   [tags,[{...table,clauses:[{...clause,kind:2,tag:-1}]}],127,body,[],110],
   [tags,[{...table,clauses:[{...clause,kind:1}]}],127,body,[],110],
   [tags,[table],127,[op(31,1),...body.slice(1)],[],229],
   [tags,[table],127,[op(31),op(66,42),op(8),op(11)],[],110],
   [tags,[table],127,[op(31),op(65,42),op(8,1),op(11)],[],230],
   [tags,[table],127,[op(31),op(65,42),op(10,1),op(11)],[],114],
   [[{params:[128],start:0,end:1}],[table],127,body,[],104],
   [[{params:[127],start:-1,end:1}],[table],127,body,[],117],
   [tags,[{...table,result:128}],127,body,[],104],
   [tags,[{...table,clauses:[{...clause,start:2,end:1}]}],127,body,[],117],
   [tags,[table],127,body,[{name:bytes('f'),index:0}],107],
   [tags,[table],127,body,[{name:bytes('tag'),index:1}],230],
   [tags,[table],127,body,[{name:new Uint8Array([255]),index:0}],108],
  ];
  const budgetTable={result:64,clauses:Array.from({length:1024},()=>({...clause,kind:2,tag:-1})),start:0,end:1};
  const atLimit=Array.from({length:1024},()=>[op(31),op(11)]).flat();
  assert.deepEqual(value.api.work([budgetTable],atLimit),{tag:'ok',val:0});
  cases.push([[],[{result:64,clauses:Array.from({length:1024},()=>({...clause,kind:2,tag:-1})),start:0,end:1}],64,Array.from({length:1025},()=>[op(31),op(11)]).flat(),[],150]);
  for(const [t,ts,r,b,es,code]of cases){const v=value.api.validate(t,ts,r,b,es);assert.equal(v.tag,'err',JSON.stringify(v));assert.equal(v.val.code,code,JSON.stringify(v));assert(Object.values(value.__memory()).every(n=>n===0));}
 }finally{await rm(directory,{recursive:true,force:true});}
});
