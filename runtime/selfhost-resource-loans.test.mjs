import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {resourceLoanOracle} from './testing/resource-loan-oracle.mjs';
import {instrument} from './testing/memory.mjs';
import {resourceLoanCases,resourceOutputCases,event as e} from './selfhost-front/resource-loans.mjs';
import {resourceExceptionalLoanCases} from './selfhost-front/resource-exceptions.mjs';
const diagnostics=new Map([
 ['empty-input',[-1,6]],['owner-leak',[1,9]],['task-leak',[1,9]],
 ['invalid-resource-id',[0,6]],['move-lent',[3,3]],
 ['canonical-1',[3,4]],['drop-type-mismatch',[1,8]],
 ['dropped-is-still-lent',[4,3]],['returned-is-still-lent',[5,3]],
 ['borrow-task-mismatch',[4,1]],['cancel-without-request',[4,5]],
]);
for(const backend of ['core','component'])test(`${backend}: resource loan lifetime contracts`,{timeout:180000},async(t)=>{
 const directory=await mkdtemp(join(tmpdir(),'walz-resource-loans-'));
 try{
  const {build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');
  await build('tests/component-fixtures/selfhost-resource-loans.walz',directory);await instrument(directory,backend);
  let arena;const v=await(await import(pathToFileURL(join(directory,'index.js')))).instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const answers=await resourceLoanOracle(resourceLoanCases.map(x=>x[1]));
  for(const[index,[name,events,expected]]of resourceLoanCases.entries()){
   const r=v.api.certify(events);assert.equal(r.tag==='ok',answers[index],name+' Lean disagreement');if(expected!==null)assert.equal(r.tag,expected?'ok':'err',name+' '+JSON.stringify(r));
   if(diagnostics.has(name)){const[event,reason]=diagnostics.get(name);assert.deepEqual(r,{tag:'err',val:{event,reason}},name+' diagnostic');}
   assert.equal(arena.live(),0);assert(Object.values(v.__memory()).every(n=>n===0));
  }

  const outputAnswers=await resourceLoanOracle(resourceOutputCases.map(([,events,outputs])=>({version:2,events,outputs})));
  const exceptions=await resourceLoanOracle(resourceExceptionalLoanCases.map(([,events])=>events));
  for(const[index,[name,events,expected]]of resourceExceptionalLoanCases.entries()){
   assert.equal(v.api.certify(events).tag,expected?'ok':'err',name);assert.equal(exceptions[index],expected,name+' Lean');
   assert.equal(arena.live(),0);assert(Object.values(v.__memory()).every(n=>n===0));
  }
  for(const[index,[name,events,outputs,expected]]of resourceOutputCases.entries()){
   const r=v.api.certifyOutputs(events,outputs);if(expected!==null)assert.equal(r.tag==='ok',expected,name);assert.equal(r.tag==='ok',outputAnswers[index],name+' Lean v2');
   assert.equal(arena.live(),0);assert(Object.values(v.__memory()).every(n=>n===0));
  }
  t.diagnostic(`${resourceLoanCases.length} v1 traces and ${resourceOutputCases.length} output contracts matched Lean`);
  const outputSets=[];
  for(const n of [2,256]){
   const outputs=Array.from({length:n},(_,owner)=>({owner,identity:7+owner%2})).reverse();
   const events=[...outputs.map(({owner,identity})=>e(0,owner,identity)),e(12)];
   outputSets.push({version:2,events,outputs},{version:2,events,outputs:outputs.slice(1)});
  }
  assert.deepEqual(await resourceLoanOracle(outputSets),[true,false,true,false]);
  for(const[index,{events,outputs}]of outputSets.entries()){
   assert.equal(v.api.certifyOutputs(events,outputs).tag,index%2?'err':'ok','exact output set at the 256-output boundary');
   assert.equal(arena.live(),0);assert(Object.values(v.__memory()).every(n=>n===0));
  }
  const budget=[];
  budget.push(e(0,0,7),e(3,0));
  for(let i=0;i<512;i++)budget.push(e(4,i,0,0));
  for(let i=0;i<512;i++)budget.push(e(6,i,0));
  budget.push(e(9,0),e(11,0));
  for(let i=1;i<901;i++)budget.push(e(3,i),e(9,i),e(11,i));
  budget.push(e(2,0,7),e(12));
  for(const events of [budget,Array(32769).fill(e(7))]){
   const r=v.api.certify(events);assert.equal(r.tag,'err');assert.equal(r.val.reason,7);
   assert.equal(arena.live(),0);assert(Object.values(v.__memory()).every(n=>n===0));
  }

 }finally{await rm(directory,{recursive:true,force:true});}
});

// Keep the protocol witnesses coupled to the independent standard Component.
test('loan traces agree with Canonical ABI return/cancel/drop behavior',{timeout:60000},async()=>{
 const {buildCanonicalBorrows}=await import('./testing/canonical-borrows.mjs');
 const {canonicalLoanTraces}=await import('./selfhost-front/resource-loans.mjs');
 const {readFile}=await import('node:fs/promises');
 const dir=await mkdtemp(join(tmpdir(),'walz-loan-canonical-'));
 try{
  await buildCanonicalBorrows(dir);const{instantiate}=await import(pathToFileURL(join(dir,'native.js')));
  const answers=await resourceLoanOracle(canonicalLoanTraces.map(x=>x[1]));
  for(const[index,[mode,,accepted]]of canonicalLoanTraces.entries()){
   let closed=0;class Resource1{constructor(n){assert.equal(n,7);}[Symbol.dispose](){closed++;}}
   const component=await instantiate(async name=>WebAssembly.compile(await readFile(join(dir,name))),{host:{Resource1}});
   assert.equal(answers[index],accepted);
   if(accepted){await component.run(mode);assert.equal(closed,1);}
   else{await assert.rejects(component.run(mode),[3,6].includes(mode)?/owned resource while borrowed/:/borrow handles still remain/);assert.equal(closed,0);}
  }
 }finally{await rm(dir,{recursive:true,force:true});}
});
