import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const operations=['nop','take0','take1','again','stop'].map(op=>op.startsWith('take')?{op:'take',id:Number(op.at(-1))}:{op});
const compound=[];
for(const body of operations){
  for(const id of [0,1])compound.push({op:'scope',id,body});
  for(const owners of [[],[0],[1],[0,1]])compound.push({op:'loop',owners,body});
  for(const other of operations){compound.push({op:'seq',items:[body,other]},{op:'branch',arms:[body,other]});}
}
const nested=[
  {op:'loop',owners:[1],body:{op:'seq',items:[{op:'take',id:1},{op:'again'}]}},
  {op:'branch',arms:[{op:'stop'},{op:'take',id:0}]},
  {op:'scope',id:0,body:{op:'branch',arms:[{op:'take',id:0},{op:'nop'}]}},
];
export const oracleInputs=[...operations,...compound,...nested].flatMap(body=>[[],[0],[1],[1,0]].map(inputs=>({inputs,body})));
export function arenaOf(op,nodes=[]){
  const children=(op.items??op.arms??(op.body?[op.body]:[])).map(child=>arenaOf(child,nodes).root);
  const root=nodes.length;
  nodes.push({kind:['nop','take','scope','seq','branch','loop','again','stop'].indexOf(op.op),slot:op.id??-1,slots:op.owners??[],children,start:0,end:1});
  return {nodes,root};
}
let result;
export function ownershipOracle(){return result??=run();}
async function run(){
  const directory=await mkdtemp(join(tmpdir(),'walz-ownership-oracle-'));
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
    await writeFile(join(directory,'Oracle.lean'),runner);
    await writeFile(join(directory,'cases.json'),JSON.stringify(oracleInputs.map(({inputs,body})=>({version:1,functions:[{name:'test',inputs,body}]}))));
    const {stdout}=await exec('lean',['+v4.34.1','--run',join(directory,'Oracle.lean'),join(directory,'cases.json')],{timeout:120000,maxBuffer:1024*1024});
    const answers=stdout.trim().split('\n').map(s=>{if(s!=='true'&&s!=='false')throw new Error('unexpected Lean oracle output: '+s);return s==='true';});
    if(answers.length!==oracleInputs.length)throw new Error('incomplete Lean oracle run');
    return answers;
  }finally{await rm(directory,{recursive:true,force:true});}
}
