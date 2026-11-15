import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {ownershipPrograms,ownershipInvalid} from './selfhost-front/ownership.mjs';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ownershipOracle,oracleInputs,arenaOf} from './testing/ownership-oracle.mjs';
import {instrument,collect} from './testing/memory.mjs';

const node=(kind,slot=-1,slots=[],children=[])=>({kind,slot,slots,children,start:0,end:1});
const cases=[
  ['empty', [node(0)], 0, [], true],
  ['take', [node(1,0)], 0, [0], true],
  ['unconsumed', [node(0)], 0, [0], false],
  ['double-take', [node(1,0),node(3,-1,[],[0,0])], 1, [0], false],
  ['same-branches', [node(1,0),node(4,-1,[],[0,0])], 1, [0], true],
  ['different-branches', [node(1,0),node(0),node(4,-1,[],[0,1])], 2, [0], false],
  ['scope-consumed', [node(1,0),node(2,0,[],[0])], 1, [], true],
  ['scope-leak', [node(0),node(2,0,[],[0])], 1, [], false],
  ['scope-collision', [node(1,0),node(2,0,[],[0])], 1, [0], false],
  ['stop-empty', [node(7)], 0, [], true],
  ['stop-live', [node(7)], 0, [0], false],
  ['loop-recur', [node(1,1),node(6),node(3,-1,[],[0,1]),node(5,-1,[1],[2]),node(1,0),node(3,-1,[],[3,4])],5,[0],true],
  ['recur-outside', [node(6)],0,[],false],
  ['empty-branch', [node(4)],0,[],false],
  ['cyclic-node', [node(3,-1,[],[0])],0,[],false],
  ['unknown-node', [node(99)],0,[],false],
  ['duplicate-input', [node(1,0)],0,[0,0],false],
];

// A shared DAG would expand exponentially without the evaluation budget.
const dag=[node(0)];for(let i=1;i<22;i++)dag.push(node(3,-1,[],[i-1,i-1]));
cases.push(['bounded-DAG',dag,dag.length-1,[],false]);
const deep=[node(0)];for(let i=1;i<131;i++)deep.push(node(3,-1,[],[i-1]));
cases.push(['bounded-depth',deep,deep.length-1,[],false],
  ['invalid-range',[{...node(0),start:2,end:1}],0,[],false],
  ['invalid-owner-id',[node(1,4096)],0,[4096],false]);

for(const backend of ['core','component'])test(`${backend}: portable ownership contract kernel`,{timeout:180000},async()=>{
  const directory=await mkdtemp(join(tmpdir(),'walz-selfhost-ownership-'));
  try{
    const {build}=await import(backend==='core'?'./build-core.mjs':'./build.mjs');
    await build('tests/component-fixtures/selfhost-ownership.walz',directory);await instrument(directory,backend);
    const {instantiate}=await import(pathToFileURL(join(directory,'index.js')));
    let arena;
    const value=await instantiate({instantiateCore:async(module,imports)=>{
      const instance=await WebAssembly.instantiate(module,imports);if(instance.exports.live)arena=instance.exports;return instance;
    }});
    for(const[name,nodes,root,inputs,accepted]of cases){
      const result=value.api.validate(nodes,root,inputs);
      assert.equal(result.tag,accepted?'ok':'err',name+' '+JSON.stringify(result));
      assert.equal(arena.live(),0,name);assert(Object.values(value.__memory()).every(n=>n===0));
    }
    const answers=await ownershipOracle();
    for(const [i,{inputs,body}]of oracleInputs.entries()){
      const {nodes,root}=arenaOf(body),result=value.api.validate(nodes,root,inputs);
      assert.equal(result.tag,answers[i]?'ok':'err','Lean disagreement '+JSON.stringify({inputs,body,result}));
      assert.equal(arena.live(),0);assert(Object.values(value.__memory()).every(n=>n===0));
    }
    if(global.gc){await collect();assert.equal(arena.live(),0);}
  }finally{await rm(directory,{recursive:true,force:true});}
});

// The full Rust checker is a second source-level oracle for the shared subset.
test('box source contracts agree with the Rust checker',{timeout:120000},async()=>{
  const exec=promisify(execFile),directory=await mkdtemp(join(tmpdir(),'walz-box-source-'));
  try{
    await exec('cargo',['build','--locked','--quiet']);
    const cli=resolve('target/debug/walz'),path=join(directory,'main.walz');
    for(const[name,source]of ownershipPrograms){
      await writeFile(path,source);await assert.doesNotReject(exec(cli,['check',path]),name);
    }
    const narrower=new Set(['box-public-owned-result','box-owned-query']);
    for(const[name,source]of ownershipInvalid){
      if(narrower.has(name))continue;
      await writeFile(path,source);await assert.rejects(exec(cli,['check',path]),undefined,name);
    }
  }finally{await rm(directory,{recursive:true,force:true});}
});
