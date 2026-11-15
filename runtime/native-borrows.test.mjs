import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildNative} from './build-native.mjs';
import {collect} from './testing/memory.mjs';
import {buildCanonicalBorrows} from './testing/canonical-borrows.mjs';

test('async resource borrows retire captures after completion and close', {timeout:60000}, async()=>{
  const directory=await mkdtemp(join(tmpdir(),'walz-native-borrows-'));
  try{
    await buildNative('tests/component-fixtures/native-borrows.walz','tests/component-fixtures/native-borrows.wit',directory,
      {bindings:'tests/component-fixtures/native-borrows.json'});
    const {instantiate}=await import(pathToFileURL(join(directory,'native.js')));
    let closed=0;
    class File{
      closed=false;
      [Symbol.dispose](){assert.equal(this.closed,false);this.closed=true;closed++;}
    }
    let readHost=async file=>{assert.equal(file.closed,false);return 21;};
    let arena;
    const component=await instantiate(async name=>WebAssembly.compile(await readFile(join(directory,name))),
      {'test:borrow-lifetimes/host':{File,make:()=>new File(),read:file=>readHost(file)}},async(module,imports)=>{
        const instance=await WebAssembly.instantiate(module,imports);
        if(typeof instance.exports.live==='function')arena=instance.exports;
        return instance;
      });
    const api=component['test:borrow-lifetimes/api'];
    const refs=[];
    async function run(){
      const file=api.make();refs.push(new WeakRef(file));
      assert.equal(await api.read(file),21);
      assert.equal(await api.twice(file),42,'a borrow may be used repeatedly, including after suspension');
      assert.equal(file.closed,false);
      api.close(file);
    }
    for(let i=0;i<12;i++)await run();
    assert.equal(closed,12);
    if(global.gc){await collect();assert.equal(refs.filter(ref=>ref.deref()!==undefined).length,0,'completed borrowed host resources must not stay in capture tables');}
    assert.equal(await api.scoped(),21);assert.equal(closed,13);

    // Queued calls retain separate identities; the first reborrows after a wait.
    const calls=[];
    readHost=file=>{
      assert.equal(file.closed,false);
      const pending=Promise.withResolvers();
      calls.push({pending,ref:new WeakRef(file)});
      return pending.promise.then(value=>{assert.equal(file.closed,false);return value;});
    };
    const waitCalls=async count=>{
      for(let i=0;calls.length<count&&i<100;i++)await new Promise(r=>setImmediate(r));
      assert.equal(calls.length,count,'the host call must have started');
    };
    async function queued(){
      let first=api.make(),second=api.make();
      const firstRef=new WeakRef(first),secondRef=new WeakRef(second);
      const a=api.twice(first);await waitCalls(1);
      const b=api.read(second);
      calls[0].pending.resolve(21);await waitCalls(2);
      assert.equal(calls[1].ref.deref(),first,'reborrowing after suspension retains the original resource');
      calls[1].pending.resolve(21);assert.equal(await a,42);
      await waitCalls(3);assert.equal(calls[2].ref.deref(),second);
      api.close(first);first=null;
      if(global.gc){await collect();assert.equal(firstRef.deref(),undefined,'a completed loan must retire while another call is pending');}
      assert.equal(closed,14);assert.equal(second.closed,false);
      calls[2].pending.resolve(21);assert.equal(await b,21);
      api.close(second);second=null;
      return secondRef;
    }
    const last=await queued();assert.equal(closed,15);
    if(global.gc){await collect();assert.equal(last.deref(),undefined);}
    readHost=async file=>{assert.equal(file.closed,false);return 21;};
    const errors=[],rejectedRefs=[];
    async function rejected(){
      const file=api.make();rejectedRefs.push(new WeakRef(file));
      try{await api.rejected(file);}catch(error){errors.push(error);}
      api.close(file);
    }
    for(let i=0;i<12;i++)await rejected();
    assert.equal(errors.length,12);assert.equal(closed,27);
    assert(arena);assert.equal(arena.live(),0,'completed calls and Result.err must release ABI allocations');
    if(global.gc){await collect();assert.equal(rejectedRefs.filter(ref=>ref.deref()!==undefined).length,0,'saved Result.err exceptions must not retain borrowed objects');}
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('canonical ABI enforces loans across yield and cooperative cancellation', {timeout:60000}, async()=>{
  const directory=await mkdtemp(join(tmpdir(),'walz-canonical-borrows-'));
  try{
    await buildCanonicalBorrows(directory);
    const {instantiate}=await import(pathToFileURL(join(directory,'native.js')));
    for(const mode of [0,1,2,3,4,5,6,7]){
      let closed=0;
      class Resource1{constructor(value){assert.equal(value,7);}[Symbol.dispose](){closed++;}}
      const component=await instantiate(async name=>WebAssembly.compile(await readFile(join(directory,name))),{host:{Resource1}});
      if([0,2,5,7].includes(mode)){
        await component.run(mode);assert.equal(closed,1,'the owner closes once, after return/cancellation');
      }else{
        await assert.rejects(component.run(mode),[3,6].includes(mode)?/owned resource while borrowed/:/borrow handles still remain/);
        assert.equal(closed,0,'invalid return/cancel/drop must trap before destroying a lent owner');
      }
    }
  }finally{await rm(directory,{recursive:true,force:true});}
});
