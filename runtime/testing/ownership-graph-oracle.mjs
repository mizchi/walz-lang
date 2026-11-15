import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';
const exec=promisify(execFile),ops=['nop','bind','take','absent','finish'];
export const graphNode=(kind,slot=-1,next=[])=>({kind,slot,next,start:0,end:1});
export function leanContract(nodes,entry,inputs,contexts){return {version:2,functions:[{name:'test',inputs:Array.from(inputs),graph:{entry,nodes:nodes.map((n,i)=>({op:ops[n.kind],...(n.slot>=0?{id:n.slot}:{}),next:n.next,context:contexts[i]?.reachable?Array.from(contexts[i].live):null}))}}]};}
export async function graphOracle(contracts){
 const directory=await mkdtemp(join(tmpdir(),'walz-owner-graph-oracle-'));
 try{
  const model=await readFile('proof/Ownership.lean','utf8');
  const runner=model.slice(0,model.lastIndexOf('\ndef main '))+`
def main (args : List String) : IO UInt32 := do
  let [path] := args | return 2
  let source ← IO.FS.readFile path
  match Lean.Json.parse source >>= Lean.Json.getArr? with
  | .error message => IO.eprintln message; return 1
  | .ok cases =>
    for item in cases do
      IO.println (if (Walz.verifyJson item).isOk then "true" else "false")
    return 0
`;
  await writeFile(join(directory,'Oracle.lean'),runner);await writeFile(join(directory,'cases.json'),JSON.stringify(contracts));
  const {stdout}=await exec('lean',['+v4.34.1','--run',join(directory,'Oracle.lean'),join(directory,'cases.json')],{timeout:120000,maxBuffer:1024*1024});
  const answers=stdout.trim().split('\n').map(s=>{if(!['true','false'].includes(s))throw new Error('unexpected Lean output '+s);return s==='true';});
  if(answers.length!==contracts.length)throw new Error('incomplete oracle');return answers;
 }finally{await rm(directory,{recursive:true,force:true});}
}
