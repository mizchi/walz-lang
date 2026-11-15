import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {instrument} from './testing/memory.mjs';
import {graphNode as n,graphOracle,leanContract} from './testing/ownership-graph-oracle.mjs';
const cases=[
 ['empty',[n(4)],0,[],true],
 ['take',[n(2,0,[1]),n(4)],0,[0],true],
 ['leak',[n(4)],0,[0],false],
 ['scope',[n(1,0,[1]),n(2,0,[2]),n(3,0,[3]),n(4)],0,[],true],
 ['scope leak',[n(1,0,[1]),n(3,0,[2]),n(4)],0,[],false],
 ['duplicate take',[n(2,0,[1]),n(2,0,[2]),n(4)],0,[0],false],
 ['join',[n(0,-1,[1,2]),n(2,0,[3]),n(2,0,[3]),n(4)],0,[0],true],
 ['bad join',[n(0,-1,[1,2]),n(2,0,[3]),n(0,-1,[3]),n(4)],0,[0],false],
 ['loop',[n(0,-1,[0,1]),n(2,0,[2]),n(4)],0,[0],true],
 ['loop loses owner',[n(0,-1,[1,2]),n(2,0,[0]),n(2,0,[3]),n(4)],0,[0],false],
 ['loop restores binding',[n(1,0,[1]),n(2,0,[2]),n(0,-1,[0,3]),n(4)],0,[],true],
 ['unreachable leak',[n(4),n(1,0,[])],0,[],true],
 ['unreachable malformed edge',[n(4),n(0,-1,[2])],0,[],false],
 ['invalid entry',[n(4)],1,[],false],
 ['duplicate input',[n(4)],0,[0,0],false],
 ['unknown step',[n(5)],0,[],false],
 ['invalid slot',[n(2,4096,[1]),n(4)],0,[4096],false],
 ['invalid range',[{...n(4),start:2,end:1}],0,[],false],
 ['nonterminal finish',[n(4,-1,[0])],0,[],false],
 ['terminal nop',[n(0)],0,[],false],
];
// Exhaustively exercise two-node transitions and backedges with 0/1 owner slots.
for(const a of [n(0),n(1,0),n(2,0),n(3,0),n(4)])for(const b of [n(0),n(1,1),n(2,1),n(3,1),n(4)])for(const inputs of [[],[0],[1],[1,0]]){
 for(const edges of [[[1],[]],[[1],[0]]])cases.push(['finite graph',[{...a,next:edges[0]},{...b,next:edges[1]}],0,inputs,null]);
}
for(const backend of ['core','component'])test(`${backend}: v2 ownership graph certificates`,{timeout:180000},async(t)=>{
 const directory=await mkdtemp(join(tmpdir(),'walz-owner-graph-'));
 try{
  const{build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');await build('tests/component-fixtures/selfhost-ownership-graph.walz',directory);await instrument(directory,backend);
  let arena;const value=await(await import(pathToFileURL(join(directory,'index.js')))).instantiate({instantiateCore:async(m,i)=>{const v=await WebAssembly.instantiate(m,i);if(v.exports.live)arena=v.exports;return v;}});
  const clean=()=>{assert.equal(arena.live(),0);assert(Object.values(value.__memory()).every(x=>x===0));};
  const contracts=[],expected=[];
  for(const[name,nodes,entry,inputs,accepted]of cases){
   const r=value.api.analyze(nodes,entry,inputs);if(accepted!==null)assert.equal(r.tag,accepted?'ok':'err',name+' '+JSON.stringify(r));clean();
   if(accepted===null){
    const states=[{reachable:0,live:[]},...[[],[0],[1],[0,1]].map(live=>({reachable:1,live}))];let exists=false;
    for(const a of states)for(const b of states){const cs=[a,b],v=value.api.certify(nodes,entry,inputs,cs);exists||=v.tag==='ok';contracts.push(leanContract(nodes,entry,inputs,cs));expected.push(v.tag==='ok');clean();}
    assert.equal(r.tag==='ok',exists,'analysis must find every finite certificate');
   }
   if(r.tag==='ok'){
    assert.equal(value.api.certify(nodes,entry,inputs,r.val).tag,'ok',name);clean();
    contracts.push(leanContract(nodes,entry,inputs,r.val));expected.push(true);
    const forged=structuredClone(r.val);forged[entry]={reachable:0,live:[]};
    assert.equal(value.api.certify(nodes,entry,inputs,forged).tag,'err',name);clean();
    contracts.push(leanContract(nodes,entry,inputs,forged));expected.push(false);
   }
  }
  // All canonical annotations, not just the analysis results, are checked by Lean.
  const nodes=[n(2,0,[1]),n(4)],states=[{reachable:0,live:[]},...[[],[0],[1],[0,1]].map(live=>({reachable:1,live}))];
  for(const a of states)for(const b of states){const cs=[a,b],r=value.api.certify(nodes,0,[0],cs);contracts.push(leanContract(nodes,0,[0],cs));expected.push(r.tag==='ok');clean();}
  assert.deepEqual(await graphOracle(contracts),expected);
  t.diagnostic(`${cases.length} graphs; ${contracts.length} certificates matched unchanged Lean v2`);
  const inputs=Array.from({length:256},(_,i)=>i);
  const small=[n(0,-1,Array(1000).fill(0))];
  assert.equal(value.api.analyze(small,0,inputs).tag,'ok');clean();
  const large=[n(0,-1,Array(5000).fill(0))],limited=value.api.analyze(large,0,inputs);
  assert.equal(limited.tag,'err');assert.equal(limited.val.reason,7);clean();
  assert.equal(value.api.certify(large,0,inputs,[{reachable:1,live:inputs}]).val.reason,7);clean();
  for(const cs of [[{reachable:2,live:[]}],[{reachable:0,live:[0]}],[{reachable:1,live:[0,0]}],[{reachable:1,live:[1,0]}],[]]){
   assert.equal(value.api.certify([n(4)],0,[],cs).tag,'err');clean();
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});
