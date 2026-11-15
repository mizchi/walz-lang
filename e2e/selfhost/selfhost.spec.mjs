import { test, expect } from "@playwright/test";
import {
  programs as frontPrograms,
  invalid as frontInvalid,
  projects as frontProjects,
  badProjects as frontBadProjects,
} from "../../runtime/selfhost-front/corpus.mjs";
for(const backend of ['core','component'])test(`${backend}: specialization origins are available in Chromium`,async({page})=>{
  await page.goto(`/${backend}/`);
  const result=await page.evaluate(async()=>{
    const {instantiate}=await import(new URL('selfhost/index.js',location.href));
    let arena;const {api}=await instantiate({instantiateCore:async(m,imports)=>{
      const instance=await WebAssembly.instantiate(m,imports);if(instance.exports.live)arena=instance.exports;return instance;
    }});
    const source=`(module (@use "walz:core" (type $option)) ;; 日本語
      (func $answer (@type.params $T) (result i32) 42)
      (func $entry (export "f") (result i32) (+ (call $answer<i32>) (call $answer<i64>))))`;
    const bytes=new TextEncoder().encode(source),decoder=new TextDecoder();
    const report=api.inventoryProject([{path:'main.walz',source:bytes}]);
    const answers=report.functions.filter(f=>f.file===0&&decoder.decode(bytes.subarray(f.start,f.end)).startsWith('(func $answer'));
    return {tag:report.result.tag,args:answers.map(f=>f.arguments.map(a=>decoder.decode(a).trim())).sort(),live:arena.live()};
  });
  expect(result).toEqual({tag:'ok',args:[['i32'],['i64']],live:0});
});
for (const backend of ["core", "component"])
  test(`${backend}: Walz compiler emits and executes Wasm in Chromium`, async ({
    page,
  }) => {
    await page.goto(`/${backend}/`);
    const result = await page.evaluate(async () => {
      const { instantiate } = await import(
        new URL("selfhost/index.js", location.href)
      );
      let arena;
      const { api } = await instantiate({
        instantiateCore: async (m, imports) => {
          const instance = await WebAssembly.instantiate(m, imports);
          if (instance.exports.live) arena = instance.exports;
          return instance;
        },
      });
      const encode = (s) => new TextEncoder().encode(s);
      const source =
        '(module (func $plus (param $x i32) (result i32) (+ $x 2)) (func (export "答え🦀") (result i32) (call $plus 40)))';
      const bad = api.compile(encode("(module (func (result i32) $missing))"));
      const parsed = api.inspect(encode("(; outer (; inner ;) ;) (module)"));
      const output = api.compile(encode(source));
      const binary = await WebAssembly.instantiate(output.val);
      const wideSource =
        '(module (func (export "sum") (param $n i64) (result i64) (local $acc i64) (block $done (loop $again (br_if $done (i64.eqz $n)) (local.set $acc (+ $acc $n)) (local.set $n (- $n 1)) (br $again))) $acc))';
      const checked = api.check(encode(wideSource));
      const wide = await WebAssembly.instantiate(
        api.compile(encode(wideSource)).val,
      );
      const mismatch = api.check(
        encode("(module (func (result i64) (i32.const 1)))"),
      );
      return {
        status: output.tag,
        answer: binary.instance.exports["答え🦀"](),
        valid: WebAssembly.validate(output.val),
        error: bad.tag,
        code: bad.val.code,
        roots: parsed.val.roots.length,
        live: arena.live(),
        checked: checked.tag,
        functions: checked.val,
        sum: String(wide.instance.exports.sum(100n)),
        mismatch: mismatch.val.code,
      };
    });
    expect(result).toEqual({
      status: "ok",
      answer: 42,
      valid: true,
      error: "err",
      code: 109,
      roots: 1,
      live: 0,
      checked: "ok",
      functions: 1,
      sum: "5050",
      mismatch: 110,
    });
  });

for (const backend of ["core", "component"])
  test(`${backend}: GC compiler output and diagnostics work in Chromium`, async ({
    page,
  }) => {
    await page.goto(`/${backend}/`);
    const result = await page.evaluate(async () => {
      const { instantiate } = await import(
        new URL("selfhost/index.js", location.href)
      );
      const { programs } = await import("/gc-corpus.mjs");
      let arena;
      const { api } = await instantiate({
        instantiateCore: async (m, imports) => {
          const i = await WebAssembly.instantiate(m, imports);
          if (i.exports.live) arena = i.exports;
          return i;
        },
      });
      const encode = (s) => new TextEncoder().encode(s);
      let count = 0,
        traps = 0;
      for (const [name, source, expected] of programs) {
        const checked = api.check(encode(source));
        if (checked.tag !== "ok")
          throw new Error(name + JSON.stringify(checked));
        const output = api.compile(encode(source));
        if (output.tag !== "ok" || !WebAssembly.validate(output.val))
          throw new Error(name);
        const { instance } = await WebAssembly.instantiate(output.val);
        if (expected === "trap") {
          let trapped = false;
          try {
            instance.exports.f();
          } catch (e) {
            if (!(e instanceof WebAssembly.RuntimeError)) throw e;
            trapped = true;
          }
          if (!trapped) throw new Error(name + " must trap");
          traps++;
        } else if (instance.exports.f() !== expected)
          throw new Error(name + " output");
        if (arena.live() !== 0) throw new Error("ABI allocation retained");
        count++;
      }
      const sample = api.compile(
        encode(await (await fetch("/gc-example.walz")).text()),
      );
      const { instance } = await WebAssembly.instantiate(sample.val);
      const bad = api.check(
        encode(
          "(module (func (param $x (ref null any)) (result (ref null eq)) (local.get $x)))",
        ),
      );
      return {
        count,
        traps,
        sum: String(instance.exports.main()),
        bad: bad.tag,
        live: arena.live(),
      };
    });
    expect(result).toEqual({
      count: 22,
      traps: 3,
      sum: "42",
      bad: "err",
      live: 0,
    });
  });

for (const backend of ["core", "component"])
  test(`${backend}: modular frontend validates and executes in Chromium`, async ({
    page,
  }) => {
    await page.goto(`/${backend}/`);
    const result = await page.evaluate(async () => {
      const { instantiate } = await import(
        new URL("selfhost/index.js", location.href)
      );
      const { programs, invalid, projects, badProjects } = await import(
        "/front-corpus.mjs"
      );
      let arena;
      const { api } = await instantiate({
        instantiateCore: async (m, imports) => {
          const instance = await WebAssembly.instantiate(m, imports);
          if (instance.exports.live) arena = instance.exports;
          return instance;
        },
      });
      const bytes = (s) => new TextEncoder().encode(s);
      const files = (p) =>
        p.map(([path, source]) => ({ path, source: bytes(source) }));
      const clean = () => {
        if (arena.live() !== 0) throw new Error("ABI allocation retained");
      };
      const run = async (name, r, expected) => {
        if (r.tag !== "ok" || !WebAssembly.validate(r.val))
          throw new Error(name + JSON.stringify(r));
        const { instance } = await WebAssembly.instantiate(r.val);
        if (expected === "trap") {
          let trapped = false;
          try {
            instance.exports.f();
          } catch (e) {
            if (!(e instanceof WebAssembly.RuntimeError)) throw e;
            trapped = true;
          }
          if (!trapped) throw new Error(name + " must trap");
        } else if (instance.exports.f() !== expected)
          throw new Error(name + " output");
        clean();
      };
      for (const [name, source, expected] of programs) {
        const checked = api.check(bytes(source));
        if (checked.tag !== "ok")
          throw new Error(name + JSON.stringify(checked));
        await run(name, api.compile(bytes(source)), expected);
      }
      for (const [name, source, code, focus] of invalid) {
        for (const r of [
          api.check(bytes(source)),
          api.compile(bytes(source)),
        ]) {
          if (r.tag !== "err" || r.val.code !== code)
            throw new Error(name + JSON.stringify(r));
          if (focus && new TextDecoder().decode(bytes(source).slice(r.val.start, r.val.end)) !== focus)
            throw new Error(name + " lost original UTF-8 range");
          clean();
        }
      }
      for (const [name, project, expected] of projects) {
        const checked = api.checkProject(files(project));
        if (checked.tag !== "ok")
          throw new Error(name + JSON.stringify(checked));
        await run(name, api.compileProject(files(project)), expected);
      }
      for (const [name, project, code] of badProjects) {
        const r = api.compileProject(files(project));
        if (r.tag !== "err" || r.val.code !== code)
          throw new Error(name + JSON.stringify(r));
        if (
          name === "source-range" &&
          (r.val.file !== 1 ||
            project[1][1].slice(r.val.start, r.val.end) !==
              "(func $bad (result i64) (i32.const 42))")
        )
          throw new Error("lost original source location");
        clean();
      }
      const imports = api.imports(
        bytes('(module (@use "./lib.walz" (func $f)))'),
      );
      return {
        programs: programs.length,
        invalid: invalid.length,
        projects: projects.length,
        badProjects: badProjects.length,
        path: imports.val[0].path,
        live: arena.live(),
      };
    });
    expect(result).toEqual({
      programs: frontPrograms.length,
      invalid: frontInvalid.length,
      projects: frontProjects.length,
      badProjects: frontBadProjects.length,
      path: "./lib.walz",
      live: 0,
    });
  });

for (const backend of ["core", "component"])
  test(`${backend}: frontend profiling reuses checked signatures in Chromium`, async ({ page }) => {
    await page.goto(`/${backend}/`);
    const result = await page.evaluate(async () => {
      const { instantiate } = await import(new URL("selfhost/index.js", location.href));
      const { repeated } = await import("/budgets.mjs");
      const { fields, types, recursive } = await import("/scaling.mjs");
      let arena;
      const { api } = await instantiate({ instantiateCore: async (m, imports) => {
        const instance = await WebAssembly.instantiate(m, imports);
        if (instance.exports.live) arena = instance.exports;
        return instance;
      }});
      const input = [{path: "main.walz", source: new TextEncoder().encode(repeated(100))}];
      const first = api.profileProject(input), second = api.profileProject(input);
      const bad = api.profileProject([{path: "main.walz", source: new TextEncoder().encode('(module (@use "walz:core" (type $unit)) (func $entry (result i32) (i64.const 1)))')}]);
      const project = (source) => [{path:"main.walz",source:new TextEncoder().encode(source)}];
      const layout = api.profileProject(project(fields(1000)));
      const manyTypes = api.profileProject(project(types(300)));
      const rec = api.profileProject(project(recursive(192)));
      return {first, second, bad, layout, manyTypes, rec, live: arena.live()};
    });
    expect(result.first.result).toEqual({tag: "ok", val: 2});
    expect(result.first.stats.signatureComputations).toBe(2);
    expect(result.first.stats.signatureHits).toBeGreaterThan(0);
    expect(result.first.stats.phase).toBe(7);
    expect(result.first.stats.renderedBytes).toBe(0);
    expect(result.first.stats.syntaxNodes).toBeGreaterThan(0);
    expect(result.first.stats.syntaxStorage).toBeGreaterThan(0);
    expect(result.second).toEqual(result.first);
    expect(result.bad.result.tag).toBe("err");
    expect(result.bad.result.val.code).toBe(110);
    expect(result.bad.stats.phase).toBe(6);
    expect(result.layout.result.tag).toBe("ok");
    expect(result.layout.stats.layoutComputations).toBe(1);
    expect(result.layout.stats.fieldComputations).toBe(1);
    expect(result.layout.stats.typeWork).toBeLessThan(4000);
    expect(result.manyTypes.result.tag).toBe("ok");
    expect(result.manyTypes.stats.heapInstances).toBe(300);
    expect(result.rec.result.tag).toBe("ok");
    expect(result.rec.stats.heapInstances).toBe(192);
    expect(result.live).toBe(0);
  });

for(const backend of ['core','component'])test(`${backend}: Core import boundaries work in Chromium`,async({page})=>{
 await page.goto(`/${backend}/`);
 const report=await page.evaluate(async()=>{
  const {instantiate}=await import(new URL('selfhost/index.js',location.href));
  const {importPrograms,importInvalid,importHost}=await import('/imports.mjs');
  let arena;
  const value=await instantiate({instantiateCore:async(m,imports)=>{
   const instance=await WebAssembly.instantiate(m,imports);if(instance.exports.live)arena=instance.exports;return instance;
  }}),{api}=value;let positive=0,negative=0;
  const files=source=>[{path:'main.walz',source:new TextEncoder().encode(source)}];
  const inventory=api.inventoryProject(files(importPrograms[0][1]));
  if(inventory.result.tag!=='ok'||inventory.functions.length!==1)throw new Error('defined-function import inventory');
  for(const[name,source,expected]of importPrograms){
   const r=api.compileProject(files(source));if(r.tag!=='ok')throw new Error(name+JSON.stringify(r));
   const {instance}=await WebAssembly.instantiate(r.val,importHost());if(instance.exports.f()!==expected)throw new Error(name);positive++;
  }
  for(const[name,source,code,projectCode=code]of importInvalid){
   const r=api.compileProject(files(source));if(r.tag!=='err'||r.val.code!==projectCode)throw new Error(name+JSON.stringify(r));negative++;
  }
  return {positive,negative,clean:arena.live()===0};
 });
 expect(report).toEqual({positive:10,negative:15,clean:true});
});
for(const backend of ['core','component'])test(`${backend}: native exceptions validate and execute in Chromium`,async({page})=>{
 await page.goto(`/${backend}/`);
 const result=await page.evaluate(async()=>{
  const {exceptionPrograms,exceptionProjects,exceptionInvalid}=await import('/exceptions.mjs');
  const {instantiate}=await import(new URL('selfhost/index.js',location.href));
  let arena;const {api}=await instantiate({instantiateCore:async(m,imports)=>{const instance=await WebAssembly.instantiate(m,imports);if(instance.exports.live)arena=instance.exports;return instance;}});
  const encode=s=>new TextEncoder().encode(s),failures=[];
  const cases=[...exceptionPrograms.map(([n,s,e])=>[n,[['main.walz',s]],e]),...exceptionProjects];
  for(const[name,files,expected]of cases){
   const r=api.compileProject(files.map(([path,source])=>({path,source:encode(source)})));
   if(r.tag!=='ok'){failures.push([name,r.val]);continue;}
   try{const {instance}=await WebAssembly.instantiate(r.val);let trapped=false,actual;
    try{actual=instance.exports.f();}catch(error){if(!(error instanceof WebAssembly.RuntimeError))throw error;trapped=true;}
    if(expected==='trap'?!trapped:trapped||actual!==expected)failures.push([name,'wrong result']);
   }catch(error){failures.push([name,String(error)]);}
  }
  for(const[name,source,code,projectCode=code]of exceptionInvalid){const r=api.compileProject([{path:'main.walz',source:encode(source)}]);if(r.tag!=='err'||r.val.code!==projectCode)failures.push([name,r]);}
  return {failures,live:arena.live()};
 });
 expect(result).toEqual({failures:[],live:0});
});
for(const backend of ['core','component'])test(`${backend}: exceptional ownership contracts work in Chromium`,async({page})=>{
 await page.goto(`/${backend}/`);
 const result=await page.evaluate(async()=>{
  const {ownershipControlPrograms,ownershipControlInvalid}=await import('/ownership-control.mjs');
  const {instantiate}=await import(new URL('selfhost/index.js',location.href));
  let arena;const {api}=await instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const failures=[],compile=s=>api.compileProject([{path:'main.walz',source:new TextEncoder().encode(s)}]);
  for(const[name,source,expected]of ownershipControlPrograms){const r=compile(source);if(r.tag!=='ok'){failures.push([name,r.val]);continue;}
   try{const {instance}=await WebAssembly.instantiate(r.val);if(instance.exports.f()!==expected)failures.push([name,'wrong result']);}catch(error){failures.push([name,String(error)]);}}
  for(const[name,source,code]of ownershipControlInvalid){const r=compile(source);if(r.tag!=='err'||r.val.code!==code)failures.push([name,r]);}
  return {failures,live:arena.live()};
 });
 expect(result).toEqual({failures:[],live:0});
});

for(const backend of ['core','component'])test(`${backend}: numeric labels and typed rethrow work in Chromium`,async({page})=>{
 await page.goto(`/${backend}/`);
 const result=await page.evaluate(async()=>{
  const {ownershipPrecisionPrograms,ownershipPrecisionInvalid}=await import('/ownership-precision.mjs');
  const {instantiate}=await import(new URL('selfhost/index.js',location.href));
  let arena;const {api}=await instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const failures=[],compile=s=>api.compileProject([{path:'main.walz',source:new TextEncoder().encode(s)}]);
  for(const[name,source,expected]of ownershipPrecisionPrograms){const r=compile(source);if(r.tag!=='ok'){failures.push([name,r.val]);continue;}
   try{const {instance}=await WebAssembly.instantiate(r.val);if(expected==='trap'){let trapped=false;try{instance.exports.f();}catch(error){if(!(error instanceof WebAssembly.RuntimeError))throw error;trapped=true;}if(!trapped)failures.push([name,'expected trap']);}else if(instance.exports.f()!==expected)failures.push([name,'wrong result']);}catch(error){failures.push([name,String(error)]);}}
  for(const[name,source,code]of ownershipPrecisionInvalid){const r=compile(source);if(r.tag!=='err'||r.val.code!==code)failures.push([name,r]);}
  return {failures,live:arena.live()};
 });
 expect(result).toEqual({failures:[],live:0});
});

for(const backend of ['core','component'])test(`${backend}: resource loan contracts work in Chromium`,async({page})=>{
 await page.goto(`/${backend}/`);
 const result=await page.evaluate(async()=>{
  const {resourceLoanCases,resourceOutputCases}=await import('/resource-loans.mjs');
  const {resourceExceptionalLoanCases}=await import('/resource-exceptions.mjs');
  const answers=await(await fetch('/resource-loans-answers.json')).json();
  const outputAnswers=await(await fetch('/resource-outputs-answers.json')).json();
  const exceptionAnswers=await(await fetch('/resource-exceptions-answers.json')).json();
  const {instantiate}=await import(new URL('loans/index.js',location.href));
  let arena;const {api}=await instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const failures=[];let checked=0;
  for(const[index,[name,events,expected]]of resourceLoanCases.entries()){
   const r=api.certify(events);
   if((r.tag==='ok')!==answers[index])failures.push([name,r]);
   if(expected!==null&&answers[index]!==expected)failures.push([name,'oracle sanity']);
   if(arena.live()!==0)failures.push([name,'live ABI allocation']);
   checked++;
  }
  let outputsChecked=0;
  for(const[index,[name,events,outputs,expected]]of resourceOutputCases.entries()){
   const r=api.certifyOutputs(events,outputs);
   if((r.tag==='ok')!==outputAnswers[index])failures.push([name,r]);
   if(expected!==null&&outputAnswers[index]!==expected)failures.push([name,'output oracle sanity']);
   if(arena.live()!==0)failures.push([name,'live output ABI allocation']);
   outputsChecked++;
  }
  let exceptionsChecked=0;
  for(const[index,[name,events,expected]]of resourceExceptionalLoanCases.entries()){
   const r=api.certify(events);
   if((r.tag==='ok')!==exceptionAnswers[index]||exceptionAnswers[index]!==expected)failures.push([name,r]);
   if(arena.live()!==0)failures.push([name,'live exceptional ABI allocation']);
   exceptionsChecked++;
  }
  return {failures,checked,outputsChecked,exceptionsChecked};
 });
 expect(result).toEqual({failures:[],checked:710,outputsChecked:2857,exceptionsChecked:11});
});

for(const backend of ['core','component'])test(`${backend}: typed resource source contracts work in Chromium`,async({page})=>{
 await page.goto(`/${backend}/`);
 const result=await page.evaluate(async()=>{
  const {resourceSourcePolicy,resourceSourcePrograms,resourceSourceInvalid,resourceSourceProjects,resourceSourceProjectInvalid}=await import('/resource-source.mjs');
  const {resourceExceptionalPrograms,resourceExceptionalInvalid,resourceExceptionalProjects}=await import('/resource-exceptions.mjs');
  const {resourceHostPrograms,resourceHostInvalid,resourceHostContractInvalid,resourceHostProjects,resourceHostCanonical,nativeHostContracts}=await import('/resource-hosts.mjs');
  const {instantiate}=await import(new URL('resource-source/index.js',location.href));
  let arena;const {api}=await instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const bytes=s=>new TextEncoder().encode(s),policy=resourceSourcePolicy.map(p=>({...p,module:bytes(p.module),name:bytes(p.name),identity:bytes(p.identity)}));
  const failures=[];
  const hosts=xs=>xs.map(x=>({...x,module:bytes(x.module),name:bytes(x.name)}));
  for(const[name,source,contracts,expected]of resourceHostPrograms){const r=api.checkHosts(bytes(source),policy,hosts(contracts));if(r.tag!=='ok')failures.push([name,r]);else{const got=[...new Set(r.val.paths.filter(p=>new TextDecoder().decode(p.function)==='$main').map(p=>p.completion))].sort();if(JSON.stringify(got)!==JSON.stringify(expected))failures.push([name,'wrong host completion',got]);}if(arena.live()!==0)failures.push([name,'live host ABI allocation']);}
  for(const[name,source,contracts,code]of [...resourceHostInvalid,...resourceHostContractInvalid.map(([n,h,c])=>[n,resourceSourcePrograms[0][1],h,c])]){const r=api.checkHosts(bytes(source),policy,hosts(contracts));if(r.tag!=='err'||r.val.code!==code)failures.push([name,r]);if(arena.live()!==0)failures.push([name,'live rejected host ABI allocation']);}
  for(const[name,files,contracts]of resourceHostProjects){const r=api.checkProjectHosts(files.map(([path,source])=>({path,source:bytes(source)})),policy,hosts(contracts));if(r.tag!=='ok')failures.push([name,r]);else if(!r.val.paths.some(p=>p.completion===(name.includes('cancel')?3:2)))failures.push([name,'missing linked host outcome']);if(arena.live()!==0)failures.push([name,'live project host ABI allocation']);}
  for(const[mode,path,accepted]of resourceHostCanonical){const r=api.checkHosts(bytes(resourceSourcePrograms[0][1]),policy,hosts([{...nativeHostContracts[0],paths:[path]}]));if((r.tag==='ok')!==accepted)failures.push(['canonical '+mode,r]);if(arena.live()!==0)failures.push([mode,'live canonical host ABI allocation']);}
  for(const[name,source]of resourceSourcePrograms){const r=api.check(bytes(source),policy);if(r.tag!=='ok')failures.push([name,r]);if(arena.live()!==0)failures.push([name,'live ABI allocation']);}
  for(const[name,source,expected]of resourceExceptionalPrograms){const r=api.check(bytes(source),policy);if(r.tag!=='ok')failures.push([name,r]);else{const got=[...new Set(r.val.paths.filter(p=>new TextDecoder().decode(p.function)==='$main').map(p=>p.exception>=0))].sort();if(JSON.stringify(got)!==JSON.stringify(expected))failures.push([name,'wrong completion',got]);}if(arena.live()!==0)failures.push([name,'live exceptional source ABI allocation']);}
  for(const[name,source,code]of [...resourceSourceInvalid,...resourceExceptionalInvalid]){const r=api.check(bytes(source),policy);if(r.tag!=='err'||r.val.code!==code)failures.push([name,r]);if(arena.live()!==0)failures.push([name,'live ABI allocation']);}
  for(const[name,files]of [...resourceSourceProjects,...resourceExceptionalProjects]){const r=api.checkProject(files.map(([path,source])=>({path,source:bytes(source)})),policy);if(r.tag!=='ok')failures.push([name,r]);else for(const p of r.val.paths)if(p.files.length!==p.events.length||p.files.some(i=>i<0||i>=files.length))failures.push([name,'invalid event origins']);if(arena.live()!==0)failures.push([name,'live project ABI allocation']);}
  for(const[name,files,code]of resourceSourceProjectInvalid){const r=api.checkProject(files.map(([path,source])=>({path,source:bytes(source)})),policy);if(r.tag!=='err'||r.val.code!==code)failures.push([name,r]);if(arena.live()!==0)failures.push([name,'live rejected project ABI allocation']);}
  return {failures};
 });
 expect(result).toEqual({failures:[]});
});

for(const backend of ['core','component'])test(`${backend}: resource programs compile and clean up in Chromium`,async({page})=>{
 await page.goto(`/${backend}/`);
 const result=await page.evaluate(async()=>{
  const {resourceCorePolicy,resourceCorePrograms,resourceCoreInvalid,resourceCoreProjects}=await import('/resource-codegen.mjs');
  const {exerciseResourceCore}=await import('/resource-core-host.mjs');
  const {instantiate}=await import(new URL('resource-compiler/index.js',location.href));
  let arena;const v=await instantiate({instantiateCore:async(m,i)=>{const x=await WebAssembly.instantiate(m,i);if(x.exports.live)arena=x.exports;return x;}});
  const bytes=s=>new TextEncoder().encode(s),lower=ps=>ps.map(p=>({...p,module:bytes(p.module),name:bytes(p.name),identity:bytes(p.identity)}));
  const failures=[];let checked=0,executions=0;
  for(const[name,input,expected,caught]of [...resourceCorePrograms.map(([n,s,e,c])=>[n,[['main.walz',s]],e,c]),...resourceCoreProjects]){
   const ps=resourceCorePolicy.map(p=>typeof expected==='bigint'&&p.name==='read'?{...p,result:2}:p);
   const r=v.api.compileResourceProject(input.map(([path,source])=>({path,source:bytes(source)})),lower(ps));
   if(r.tag!=='ok')failures.push([name,r]);else try{if(!WebAssembly.validate(r.val))throw new Error('invalid Core Wasm');executions+=await exerciseResourceCore(r.val,expected,caught);}catch(e){failures.push([name,String(e)]);}
   if(arena.live()!==0)failures.push([name,'live compiler ABI allocation']);checked++;
  }
  for(const[name,source,code]of resourceCoreInvalid){const r=v.api.compileResourceProject([{path:'main.walz',source:bytes(source)}],lower(resourceCorePolicy));if(r.tag!=='err'||r.val.code!==code)failures.push([name,r]);if(arena.live()!==0)failures.push([name,'live rejected ABI allocation']);}
  return {failures,checked,executions,expected:resourceCorePrograms.length+resourceCoreProjects.length};
 });
 expect(result.failures).toEqual([]);expect(result.checked).toBe(result.expected);expect(result.executions).toBe(result.expected*15);
});
