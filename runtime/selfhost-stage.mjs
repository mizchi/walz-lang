// Fixed-point verification of the supported compiler, not Rust feature parity.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openCompiler,sourceRecords,recorderRecords,sha256} from './selfhost/profiling.mjs';
import {readProject} from './selfhost/files.mjs';
import {openStage} from './selfhost/staged.mjs';
import {resourceSourcePolicy,resourceSourcePrograms,resourceSourceInvalid,resourceSourceProjects,resourceSourceProjectInvalid} from './selfhost-front/resource-source.mjs';
import {resourceExceptionalPrograms,resourceExceptionalInvalid,resourceExceptionalProjects,resourceExceptionalLoanCases} from './selfhost-front/resource-exceptions.mjs';
import {resourceHostPrograms,resourceHostInvalid,resourceHostContractInvalid,resourceHostProjects,resourceHostCanonical} from './selfhost-front/resource-hosts.mjs';
import {resourceCorePolicy,resourceCorePrograms,resourceCoreInvalid,resourceCoreProjects} from './selfhost-front/resource-codegen.mjs';
import {openResourceCompiler} from './selfhost/resource-compiler.mjs';
import {exerciseResourceCore} from './testing/resource-core-host.mjs';
import {openResourceSource} from './selfhost/resource-source.mjs';
import {resourceLoanCases,resourceOutputCases} from './selfhost-front/resource-loans.mjs';
import {openResourceLoans} from './selfhost/resource-loans.mjs';
import {ownershipPrecisionPrograms,ownershipPrecisionInvalid} from './selfhost-front/ownership-precision.mjs';
import {ownershipControlPrograms,ownershipControlInvalid} from './selfhost-front/ownership-control.mjs';
import {exceptionPrograms,exceptionProjects,exceptionInvalid} from './selfhost-front/exceptions.mjs';
import {importPrograms,importInvalid,importHost} from './selfhost-front/imports.mjs';
import {programs,projects,invalid,badProjects} from './selfhost-front/corpus.mjs';
const encode=s=>new TextEncoder().encode(s);
const records=files=>files.map(([path,source])=>({path,source:encode(source)}));
const cases=()=>({
  positive:[...programs.map(([name,source,expected])=>[name,[['main.walz',source]],expected]),...projects],
  imports:importPrograms,importInvalid,
  ownershipControlPrograms,ownershipControlInvalid,
  ownershipPrecisionPrograms,ownershipPrecisionInvalid,resourceLoanCases,resourceOutputCases,
  resourceSourcePolicy,resourceSourcePrograms,resourceSourceInvalid,resourceSourceProjects,resourceSourceProjectInvalid,
  resourceExceptionalPrograms,resourceExceptionalInvalid,resourceExceptionalProjects,resourceExceptionalLoanCases,
  resourceHostPrograms,resourceHostInvalid,resourceHostContractInvalid,resourceHostProjects,resourceHostCanonical,
  resourceCorePolicy,resourceCorePrograms,resourceCoreInvalid,resourceCoreProjects,
  exceptions:[...exceptionPrograms.map(([n,s,e])=>[n,[['main.walz',s]],e]),...exceptionProjects],exceptionInvalid,
  negative:[...invalid.map(([name,source,code])=>[name,[['main.walz',source]],code]),...badProjects],
});
export async function verifyStages(seedPath,output){
  output=resolve(output);
  await mkdir(dirname(output),{recursive:true});
  await mkdir(output); // Never replace a previous source or measurement capture.
  const seed=await openCompiler(seedPath),{files,error}=await readProject(seed.api,'examples/selfhost/staged.walz');
  assert.ifError(error&&new Error(JSON.stringify(error)));
  const subject=files=>({sources:sourceRecords(files),labels:files.map(f=>f.path)});
  const inputs=subject(files),inputHash=sha256(JSON.stringify(inputs)),corpus=cases();
  const corpusText=JSON.stringify(corpus,(_,v)=>typeof v==='bigint'?{i64:v.toString()}:v);
  await mkdir(join(output,'inputs'));
  for(let i=0;i<files.length;i++)await writeFile(join(output,'inputs',`${i}.walz`),files[i].source,{flag:'wx'});
  await writeFile(join(output,'inputs.json'),JSON.stringify({...inputs,sha256:inputHash},null,2)+'\n',{flag:'wx'});
  await writeFile(join(output,'cases.json'),corpusText+'\n',{flag:'wx'});
  const report={schema:'walz-selfhost-stages-v11',status:'started',
    environment:{node:process.version,v8:process.versions.v8,platform:process.platform,arch:process.arch},
    seed:seed.artifacts,recorder:[...await recorderRecords(import.meta.url),
      {path:'runtime/selfhost/staged.mjs',sha256:sha256(await readFile(new URL('./selfhost/staged.mjs',import.meta.url)))},
      {path:'runtime/selfhost/resource-loans.mjs',sha256:sha256(await readFile(new URL('./selfhost/resource-loans.mjs',import.meta.url)))},
      {path:'runtime/selfhost/resource-source.mjs',sha256:sha256(await readFile(new URL('./selfhost/resource-source.mjs',import.meta.url)))},
      {path:'runtime/selfhost/resource-compiler.mjs',sha256:sha256(await readFile(new URL('./selfhost/resource-compiler.mjs',import.meta.url)))},
      {path:'runtime/testing/resource-core-host.mjs',sha256:sha256(await readFile(new URL('./testing/resource-core-host.mjs',import.meta.url)))}],sources:inputs.sources,
    inputsSha256:inputHash,casesSha256:sha256(corpusText+'\n'),stages:[],binaryEquality:false,
    verified:{positive:0,negative:0,imports:0,importRejections:0,exceptions:0,exceptionRejections:0,ownershipControl:0,ownershipControlRejections:0,ownershipPrecision:0,ownershipPrecisionRejections:0,resourceLoans:0,resourceOutputs:0,resourceSource:0,resourceSourceRejections:0,resourceProjects:0,resourceProjectRejections:0,resourceExceptionLoans:0,resourceExceptionSource:0,resourceExceptionRejections:0,resourceExceptionProjects:0,resourceHostSource:0,resourceHostRejections:0,resourceHostProjects:0,resourceHostCanonical:0,resourceCorePrograms:0,resourceCoreProjects:0,resourceCoreRejections:0,resourceCoreExecutions:0},error:null};
  async function save(status){report.status=status;await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(status);}
  async function compile(api,label,input=files){
    await save('compiling-'+label);
    const hash=sha256(JSON.stringify(subject(input)));
    if(input===files)assert.equal(hash,inputHash,'source inputs changed');
    const start=performance.now(),result=api.compileProject(input),elapsedMs=performance.now()-start;
    assert.equal(sha256(JSON.stringify(subject(input))),hash,'compiler mutated source inputs');
    if(result.tag!=='ok'){report.error={stage:label,...result.val};await save('failed');throw new Error(JSON.stringify(report.error));}
    assert.ok(WebAssembly.validate(result.val),label+' must independently validate');
    await writeFile(join(output,label+'.wasm'),result.val,{flag:'wx'});
    report.stages.push({name:label,bytes:result.val.length,sha256:sha256(result.val),elapsedMs,inputsSha256:hash});
    return result.val;
  }
  try{
    // The Rust-built seed uses Core+JSPI transport. Both self-compiled stages
    // expose the same small Core/GC test bridge and receive identical sources.
    const first=await compile(seed.api,'stage1'),stage1=await openStage(first);
    const second=await compile(stage1,'stage2'),stage2=await openStage(second);
    assert.deepEqual(second,first,'self-compiled stage binaries must match byte for byte');
    report.binaryEquality=true;
    const portable=await readProject(seed.api,'examples/selfhost/portable.walz');
    assert.ifError(portable.error&&new Error(JSON.stringify(portable.error)));
    await mkdir(join(output,'portable-inputs'));
    for(let i=0;i<portable.files.length;i++)await writeFile(join(output,'portable-inputs',`${i}.walz`),portable.files[i].source,{flag:'wx'});
    await writeFile(join(output,'portable-inputs.json'),JSON.stringify(subject(portable.files),null,2)+'\n',{flag:'wx'});
    const portable1=await compile(stage1,'portable1',portable.files),portable2=await compile(stage2,'portable2',portable.files);
    assert.deepEqual(portable2,portable1,'portable compiler output must match too');
    assert.deepEqual(WebAssembly.Module.exports(await WebAssembly.compile(portable1)).map(e=>[e.name,e.kind]),
      ['compile','check','compile-project','check-project','imports'].map(name=>[name,'function']));
    await save('verifying-cases');
    for(const [name,p,expected] of corpus.positive){
      const input=records(p),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'ok',name+' seed '+JSON.stringify(reference.tag==='err'?reference.val:null));
      for(const [label,api] of [['stage1',stage1],['stage2',stage2]]){
        const result=api.compileProject(input);
        assert.equal(result.tag,'ok',label+' '+name+' '+JSON.stringify(result.tag==='err'?result.val:null));
        assert.deepEqual(result.val,reference.val,label+' '+name+' emitted bytes');
        assert.ok(WebAssembly.validate(result.val),label+' '+name);
        const {instance}=await WebAssembly.instantiate(result.val);
        if(expected==='trap')assert.throws(()=>instance.exports.f(),WebAssembly.RuntimeError,name);
        else assert.equal(instance.exports.f(),expected,label+' '+name);
      }
      report.verified.positive++;
      if(report.verified.positive%20===0)await save('verifying-cases');
    }
    for(const [name,p,code] of corpus.negative){
      const input=records(p),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'err',name+' seed');assert.equal(reference.val.code,code,name+' seed code');
      for(const [label,api] of [['stage1',stage1],['stage2',stage2]])
        assert.deepEqual(api.compileProject(input),reference,label+' '+name+' original diagnostics');
      report.verified.negative++;
      if(report.verified.negative%20===0)await save('verifying-cases');
    }
    for(const [name,source,expected] of corpus.imports){
      const input=records([['main.walz',source]]),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'ok',name+' seed '+JSON.stringify(reference.tag==='err'?reference.val:null));
      for(const [label,api] of [['stage1',stage1],['stage2',stage2]]){
        const result=api.compileProject(input);assert.deepEqual(result,reference,label+' '+name);
        assert.ok(WebAssembly.validate(result.val));
        const {instance}=await WebAssembly.instantiate(result.val,importHost());assert.equal(instance.exports.f(),expected,name);
      }
      report.verified.imports++;
    }
    for(const [name,source,code,projectCode=code] of corpus.importInvalid){
      const input=records([['main.walz',source]]),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'err',name);assert.equal(reference.val.code,projectCode,name);
      for(const api of [stage1,stage2])assert.deepEqual(api.compileProject(input),reference,name+' original diagnostic');
      report.verified.importRejections++;
    }
    for(const [name,files,expected] of corpus.exceptions){
      const input=records(files),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'ok',name+' seed '+JSON.stringify(reference.tag==='err'?reference.val:null));
      for(const [label,api] of [['stage1',stage1],['stage2',stage2]]){
        const result=api.compileProject(input);assert.deepEqual(result,reference,label+' '+name);
        assert.ok(WebAssembly.validate(result.val));const {instance}=await WebAssembly.instantiate(result.val);
        if(expected==='trap')assert.throws(()=>instance.exports.f(),WebAssembly.RuntimeError,name);
        else assert.equal(instance.exports.f(),expected,name);
      }
      report.verified.exceptions++;
    }
    for(const [name,source,code,projectCode=code] of corpus.exceptionInvalid){
      const input=records([['main.walz',source]]),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'err',name);assert.equal(reference.val.code,projectCode,name);
      for(const api of [stage1,stage2])assert.deepEqual(api.compileProject(input),reference,name+' original diagnostic');
      report.verified.exceptionRejections++;
    }
    for(const [name,source,expected] of corpus.ownershipControlPrograms){
      const input=records([['main.walz',source]]),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'ok',name+' seed '+JSON.stringify(reference.tag==='err'?reference.val:null));
      for(const [label,api] of [['stage1',stage1],['stage2',stage2]]){
        const r=api.compileProject(input);assert.deepEqual(r,reference,label+' '+name);assert.ok(WebAssembly.validate(r.val));
        const {instance}=await WebAssembly.instantiate(r.val);assert.equal(instance.exports.f(),expected,name);
      }
      report.verified.ownershipControl++;
    }
    for(const [name,source,code] of corpus.ownershipControlInvalid){
      const input=records([['main.walz',source]]),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'err',name);assert.equal(reference.val.code,code,name);
      for(const api of [stage1,stage2])assert.deepEqual(api.compileProject(input),reference,name+' original diagnostic');
      report.verified.ownershipControlRejections++;
    }
    for(const [name,source,expected] of corpus.ownershipPrecisionPrograms){
      const input=records([['main.walz',source]]),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'ok',name+' seed '+JSON.stringify(reference.tag==='err'?reference.val:null));
      for(const [label,api] of [['stage1',stage1],['stage2',stage2]]){
        const r=api.compileProject(input);assert.deepEqual(r,reference,label+' '+name);assert.ok(WebAssembly.validate(r.val));
        const {instance}=await WebAssembly.instantiate(r.val);
        if(expected==='trap')assert.throws(()=>instance.exports.f(),WebAssembly.RuntimeError,name);
        else assert.equal(instance.exports.f(),expected,name);
      }
      report.verified.ownershipPrecision++;
    }
    for(const [name,source,code] of corpus.ownershipPrecisionInvalid){
      const input=records([['main.walz',source]]),reference=seed.api.compileProject(input);
      assert.equal(reference.tag,'err',name);assert.equal(reference.val.code,code,name);
      for(const api of [stage1,stage2])assert.deepEqual(api.compileProject(input),reference,name+' original diagnostic');
      report.verified.ownershipPrecisionRejections++;
    }
    // This independent library is self-compiled; it does not enable resource
    // source forms or supply a host/CANON adapter to the compiler.
    const loans=await readProject(seed.api,'examples/selfhost/resource-loans.walz');
    assert.ifError(loans.error&&new Error(JSON.stringify(loans.error)));
    await mkdir(join(output,'loan-inputs'));
    for(let i=0;i<loans.files.length;i++)await writeFile(join(output,'loan-inputs',`${i}.walz`),loans.files[i].source,{flag:'wx'});
    await writeFile(join(output,'loan-inputs.json'),JSON.stringify(subject(loans.files),null,2)+'\n',{flag:'wx'});
    const loanSeed=await compile(seed.api,'loans-seed',loans.files);
    const loan1=await compile(stage1,'loans1',loans.files),loan2=await compile(stage2,'loans2',loans.files);
    assert.deepEqual(loan1,loanSeed);assert.deepEqual(loan2,loanSeed);
    const checkSeed=await openResourceLoans(loanSeed),check1=await openResourceLoans(loan1),check2=await openResourceLoans(loan2);
    for(const[name,events,expected]of corpus.resourceLoanCases){
      const reference=checkSeed(events);
      if(expected!==null)assert.equal(reference.tag==='ok',expected,name);
      assert.deepEqual(check1(events),reference,name+' stage1');assert.deepEqual(check2(events),reference,name+' stage2');
      report.verified.resourceLoans++;
    }
    for(const[name,events,outputs,expected]of corpus.resourceOutputCases){
      const reference=checkSeed(events,outputs);
      if(expected!==null)assert.equal(reference.tag==='ok',expected,name);
      assert.deepEqual(check1(events,outputs),reference,name+' stage1');assert.deepEqual(check2(events,outputs),reference,name+' stage2');
      report.verified.resourceOutputs++;
    }
    for(const[name,events,expected]of corpus.resourceExceptionalLoanCases){
      const reference=checkSeed(events);assert.equal(reference.tag==='ok',expected,name);
      assert.deepEqual(check1(events),reference,name+' stage1');assert.deepEqual(check2(events),reference,name+' stage2');report.verified.resourceExceptionLoans++;
    }
    for(let i=0;i<loans.files.length;i++)assert.equal(sha256(await readFile(join(output,'loan-inputs',`${i}.walz`))),sha256(loans.files[i].source));
    const resource=await readProject(seed.api,'examples/selfhost/resource-source.walz');
    assert.ifError(resource.error&&new Error(JSON.stringify(resource.error)));
    await mkdir(join(output,'resource-source-inputs'));
    for(let i=0;i<resource.files.length;i++)await writeFile(join(output,'resource-source-inputs',`${i}.walz`),resource.files[i].source,{flag:'wx'});
    await writeFile(join(output,'resource-source-inputs.json'),JSON.stringify(subject(resource.files),null,2)+'\n',{flag:'wx'});
    const resourceSeed=await compile(seed.api,'resource-source-seed',resource.files);
    const resource1=await compile(stage1,'resource-source1',resource.files),resource2=await compile(stage2,'resource-source2',resource.files);
    assert.deepEqual(resource1,resourceSeed);assert.deepEqual(resource2,resourceSeed);
    const inspectSeed=await openResourceSource(resourceSeed),inspect1=await openResourceSource(resource1),inspect2=await openResourceSource(resource2);
    for(const[name,source]of corpus.resourceSourcePrograms){
      const r=inspectSeed(source,corpus.resourceSourcePolicy);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));
      assert.deepEqual(inspect1(source,corpus.resourceSourcePolicy),r,name+' stage1');assert.deepEqual(inspect2(source,corpus.resourceSourcePolicy),r,name+' stage2');report.verified.resourceSource++;
    }
    for(const[name,source,code]of corpus.resourceSourceInvalid){
      const r=inspectSeed(source,corpus.resourceSourcePolicy);assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name);
      assert.deepEqual(inspect1(source,corpus.resourceSourcePolicy),r,name+' stage1');assert.deepEqual(inspect2(source,corpus.resourceSourcePolicy),r,name+' stage2');report.verified.resourceSourceRejections++;
    }
    for(const[name,files]of corpus.resourceSourceProjects){
      const input=records(files),r=inspectSeed.project(input,corpus.resourceSourcePolicy);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));
      assert.deepEqual(inspect1.project(input,corpus.resourceSourcePolicy),r,name+' stage1');assert.deepEqual(inspect2.project(input,corpus.resourceSourcePolicy),r,name+' stage2');report.verified.resourceProjects++;
    }
    for(const[name,files,code]of corpus.resourceSourceProjectInvalid){
      const input=records(files),r=inspectSeed.project(input,corpus.resourceSourcePolicy);assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name);
      assert.deepEqual(inspect1.project(input,corpus.resourceSourcePolicy),r,name+' stage1');assert.deepEqual(inspect2.project(input,corpus.resourceSourcePolicy),r,name+' stage2');report.verified.resourceProjectRejections++;
    }
    for(const[name,source,expected]of corpus.resourceExceptionalPrograms){
      const r=inspectSeed(source,corpus.resourceSourcePolicy);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));
      assert.deepEqual([...new Set(r.val.paths.filter(p=>new TextDecoder().decode(p.function)==='$main').map(p=>p.exception>=0))].sort(),expected,name+' completions');
      assert.deepEqual(inspect1(source,corpus.resourceSourcePolicy),r,name+' stage1');assert.deepEqual(inspect2(source,corpus.resourceSourcePolicy),r,name+' stage2');report.verified.resourceExceptionSource++;
    }
    for(const[name,source,code]of corpus.resourceExceptionalInvalid){
      const r=inspectSeed(source,corpus.resourceSourcePolicy);assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name);
      assert.deepEqual(inspect1(source,corpus.resourceSourcePolicy),r,name+' stage1');assert.deepEqual(inspect2(source,corpus.resourceSourcePolicy),r,name+' stage2');report.verified.resourceExceptionRejections++;
    }
    for(const[name,files]of corpus.resourceExceptionalProjects){
      const input=records(files),r=inspectSeed.project(input,corpus.resourceSourcePolicy);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));
      assert.deepEqual(inspect1.project(input,corpus.resourceSourcePolicy),r,name+' stage1');assert.deepEqual(inspect2.project(input,corpus.resourceSourcePolicy),r,name+' stage2');report.verified.resourceExceptionProjects++;
    }
    for(const[name,source,contracts,expected]of corpus.resourceHostPrograms){
      const r=inspectSeed.hosts(source,corpus.resourceSourcePolicy,contracts);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));
      assert.deepEqual([...new Set(r.val.paths.filter(p=>new TextDecoder().decode(p.function)==='$main').map(p=>p.completion))].sort(),expected,name+' completion');
      assert.deepEqual(inspect1.hosts(source,corpus.resourceSourcePolicy,contracts),r,name+' stage1');assert.deepEqual(inspect2.hosts(source,corpus.resourceSourcePolicy,contracts),r,name+' stage2');report.verified.resourceHostSource++;
    }
    for(const[name,source,contracts,code]of [...corpus.resourceHostInvalid,...corpus.resourceHostContractInvalid.map(([n,h,c])=>[n,corpus.resourceSourcePrograms[0][1],h,c])]){
      const r=inspectSeed.hosts(source,corpus.resourceSourcePolicy,contracts);assert.equal(r.tag,'err',name);assert.equal(r.val.code,code,name);
      assert.deepEqual(inspect1.hosts(source,corpus.resourceSourcePolicy,contracts),r,name+' stage1');assert.deepEqual(inspect2.hosts(source,corpus.resourceSourcePolicy,contracts),r,name+' stage2');report.verified.resourceHostRejections++;
    }
    for(const[name,files,contracts]of corpus.resourceHostProjects){
      const input=records(files),r=inspectSeed.projectHosts(input,corpus.resourceSourcePolicy,contracts);assert.equal(r.tag,'ok',name+' '+JSON.stringify(r));assert(r.val.paths.some(p=>p.completion===(name.includes('cancel')?3:2)),name+' linked host outcome');
      assert.deepEqual(inspect1.projectHosts(input,corpus.resourceSourcePolicy,contracts),r,name+' stage1');assert.deepEqual(inspect2.projectHosts(input,corpus.resourceSourcePolicy,contracts),r,name+' stage2');report.verified.resourceHostProjects++;
    }
    for(const[mode,path,accepted]of corpus.resourceHostCanonical){
      const h=[{module:'files',name:'read',abi:1,paths:[path]}],source=corpus.resourceSourcePrograms[0][1];
      const r=inspectSeed.hosts(source,corpus.resourceSourcePolicy,h);assert.equal(r.tag==='ok',accepted,'canonical '+mode);
      assert.deepEqual(inspect1.hosts(source,corpus.resourceSourcePolicy,h),r);assert.deepEqual(inspect2.hosts(source,corpus.resourceSourcePolicy,h),r);report.verified.resourceHostCanonical++;
    }
    for(let i=0;i<resource.files.length;i++)assert.equal(sha256(await readFile(join(output,'resource-source-inputs',`${i}.walz`))),sha256(resource.files[i].source));
    // The optional, policy-aware entry is self-built separately to keep the
    // ordinary compiler within its existing source budget and authority boundary.
    const coreResource=await readProject(seed.api,'examples/selfhost/resource-compiler.walz');
    assert.ifError(coreResource.error&&new Error(JSON.stringify(coreResource.error)));
    await mkdir(join(output,'resource-compiler-inputs'));
    for(let i=0;i<coreResource.files.length;i++)await writeFile(join(output,'resource-compiler-inputs',`${i}.walz`),coreResource.files[i].source,{flag:'wx'});
    await writeFile(join(output,'resource-compiler-inputs.json'),JSON.stringify(subject(coreResource.files),null,2)+'\n',{flag:'wx'});
    const resourceCompilerSeed=await compile(seed.api,'resource-compiler-seed',coreResource.files);
    const resourceCompiler1=await compile(stage1,'resource-compiler1',coreResource.files),resourceCompiler2=await compile(stage2,'resource-compiler2',coreResource.files);
    assert.deepEqual(resourceCompiler1,resourceCompilerSeed);assert.deepEqual(resourceCompiler2,resourceCompilerSeed);
    const resourceCompilers=await Promise.all([resourceCompilerSeed,resourceCompiler1,resourceCompiler2].map(openResourceCompiler));
    for(const[name,input,expected,caught]of [
      ...corpus.resourceCorePrograms.map(([n,s,e,c])=>[n,[['main.walz',s]],e,c]),...corpus.resourceCoreProjects]){
      const policies=corpus.resourceCorePolicy.map(p=>typeof expected==='bigint'&&p.name==='read'?{...p,result:2}:p);
      const reference=resourceCompilers[0](records(input),policies);assert.equal(reference.tag,'ok',name+' '+JSON.stringify(reference.tag==='err'?reference.val:null));
      for(const compile of resourceCompilers){
        const r=compile(records(input),policies);assert.deepEqual(r,reference,name+' resource emitted bytes');
        assert(WebAssembly.validate(r.val),name);report.verified.resourceCoreExecutions+=await exerciseResourceCore(r.val,expected,caught);
      }
      report.verified[input.length===1?'resourceCorePrograms':'resourceCoreProjects']++;
    }
    for(const[name,source,code]of corpus.resourceCoreInvalid){
      const reference=resourceCompilers[0](records([['main.walz',source]]),corpus.resourceCorePolicy);
      assert.equal(reference.tag,'err',name);assert.equal(reference.val.code,code,name);
      for(const compile of resourceCompilers)assert.deepEqual(compile(records([['main.walz',source]]),corpus.resourceCorePolicy),reference,name+' resource diagnostic');
      report.verified.resourceCoreRejections++;
    }
    for(let i=0;i<coreResource.files.length;i++)assert.equal(sha256(await readFile(join(output,'resource-compiler-inputs',`${i}.walz`))),sha256(coreResource.files[i].source));
    // Verify the retained capture as well as the in-memory subjects.
    for(let i=0;i<files.length;i++)assert.equal(sha256(await readFile(join(output,'inputs',`${i}.walz`))),sha256(files[i].source));
    for(let i=0;i<portable.files.length;i++)assert.equal(sha256(await readFile(join(output,'portable-inputs',`${i}.walz`))),sha256(portable.files[i].source));
    assert.equal(sha256(await readFile(join(output,'cases.json'))),report.casesSha256);
    await save('complete');return report;
  }catch(error){report.error??={message:String(error.stack??error)};await save('failed');throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [seed,output]=process.argv.slice(2);
  if(!seed||!output)throw new Error('usage: selfhost-stage.mjs seed-profile-compiler new-output-directory');
  await verifyStages(seed,output);
}
