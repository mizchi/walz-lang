// Compile a project with the policy-aware, self-hosted Core resource compiler.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openCompiler} from './selfhost/profiling.mjs';
import {readProject} from './selfhost/files.mjs';
import {openResourceCompiler} from './selfhost/resource-compiler.mjs';
export async function compileResourceFile(input, policyFile, output, compiler, discovery) {
  const {api}=await openCompiler(discovery), {files,error}=await readProject(api,input);
  if(error)throw new Error(JSON.stringify(error));
  const compile=await openResourceCompiler(await readFile(compiler));
  const result=compile(files,JSON.parse(await readFile(policyFile,'utf8')));
  if(result.tag==='err')throw new Error(JSON.stringify(result.val));
  if(!WebAssembly.validate(result.val))throw new Error('generated Core Wasm failed validation');
  await mkdir(dirname(resolve(output)),{recursive:true});
  await writeFile(output,result.val);
  return result.val.length;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [input,policy,output,compiler='target/selfhost-resource-compiler.wasm',discovery='target/selfhost-profile/compiler']=process.argv.slice(2);
  if(!input||!policy||!output)throw new Error('usage: selfhost-resource-compile.mjs input.walz policies.json output.wasm [resource-compiler.wasm] [discovery-compiler-directory]');
  console.log(`${await compileResourceFile(input,policy,output,compiler,discovery)} bytes`);
}
