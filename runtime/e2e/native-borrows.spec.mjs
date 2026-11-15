import {test,expect} from '@playwright/test';

test('async borrowed host objects survive work and collect after close',async({page,context})=>{
  await page.goto('/');
  const result=await page.evaluate(async()=>{
    const {instantiate}=await import('/walz/native.js');
    let closed=0;
    class File{closed=false;[Symbol.dispose](){if(this.closed)throw new Error('double close');this.closed=true;closed++;}}
    let enter,release;
    const entered=new Promise(resolve=>{enter=resolve;}),waiting=new Promise(resolve=>{release=resolve;});
    let wait=true;const refs=[];
    const host={File,make:()=>{const file=new File();refs.push(new WeakRef(file));return file;},read:async file=>{
      if(file.closed)throw new Error('use after close');
      if(wait){enter();await waiting;}
      if(file.closed)throw new Error('closed before host work completed');
      return 21;
    }};
    const arenas=[];
    const component=await instantiate(async name=>WebAssembly.compile(await(await fetch('/walz/'+name)).arrayBuffer()),{'test:borrow-lifetimes/host':host},async(module,imports)=>{
      const instance=await WebAssembly.instantiate(module,imports);if(typeof instance.exports.live==='function')arenas.push(instance.exports);return instance;
    });
    const api=component['test:borrow-lifetimes/api'];
    const pending=api.scoped();await entered;
    if(closed!==0)throw new Error('borrowed resource was closed before completion');
    wait=false;release();if(await pending!==21||closed!==1)throw new Error('scoped owner did not close exactly once');
    async function run(){const file=api.make();if(await api.twice(file)!==42)throw new Error('borrow was not reusable');api.close(file);}
    for(let i=0;i<20;i++)await run();
    const errors=[];
    async function rejected(){const file=api.make();try{await api.rejected(file);}catch(error){errors.push(error);}api.close(file);}
    for(let i=0;i<12;i++)await rejected();
    window.borrowAudit={api,refs,errors};
    return {closed,scopedSuspension:true,retainedErrors:errors.length,liveAllocations:arenas.reduce((n,a)=>n+a.live(),0)};
  });
  expect(result).toEqual({closed:33,scopedSuspension:true,retainedErrors:12,liveAllocations:0});
  const cdp=await context.newCDPSession(page);
  for(let i=0;i<4;i++)await cdp.send('HeapProfiler.collectGarbage');
  expect(await page.evaluate(()=>window.borrowAudit.refs.filter(ref=>ref.deref()!==undefined).length)).toBe(0);
});

test('canonical loan rules cover successful and invalid cooperative cancellation',async({page})=>{
  await page.goto('/');
  const result=await page.evaluate(async()=>{
    const {instantiate}=await import('/canonical/native.js');const result=[];
    for(const mode of [0,1,2,3,4,5,6,7]){
      let closed=0;class Resource1{[Symbol.dispose](){closed++;}}
      const component=await instantiate(async name=>WebAssembly.compile(await(await fetch('/canonical/'+name)).arrayBuffer()),{host:{Resource1}});
      try{await component.run(mode);result.push({mode,closed,status:'returned'});}
      catch(error){result.push({mode,closed,status:'trapped',message:error.message});}
    }
    return result;
  });
  for(const row of result){
    if([0,2,5,7].includes(row.mode))expect(row).toEqual({mode:row.mode,closed:1,status:'returned'});
    else{expect(row.closed).toBe(0);expect(row.status).toBe('trapped');expect(row.message).toMatch([3,6].includes(row.mode)?/owned resource while borrowed/:/borrow handles still remain/);}
  }
});
