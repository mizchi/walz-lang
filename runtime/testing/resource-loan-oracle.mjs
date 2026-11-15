import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
export async function resourceLoanOracle(traces){
 const directory=await mkdtemp(join(tmpdir(),'walz-loan-oracle-'));
 try{
  const path=join(directory,'cases.json');await writeFile(path,JSON.stringify(traces));
  const {stdout}=await exec('lean',['+v4.34.1','--run','proof/ResourceLoans.lean',path],{timeout:120000,maxBuffer:1024*1024});
  const answers=stdout.trim().split('\n').map(s=>{if(!['true','false'].includes(s))throw new Error('unexpected Lean output '+s);return s==='true';});
  if(answers.length!==traces.length)throw new Error('incomplete loan oracle');return answers;
 }finally{await rm(directory,{recursive:true,force:true});}
}
