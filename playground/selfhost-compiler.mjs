import {openStage} from "./selfhost/bridge.mjs";
import {compileWithSelfhost} from "./selfhost/browser.mjs";

let ready;
let metadata, libraries;
export function prepareSelfhost(){
  return ready??=load().catch(error=>{ready=undefined;throw error;});
}
export async function compileSelfhost(source){
  const api=await prepareSelfhost();
  return compileWithSelfhost(api,source,{readBundled});
}
async function readBundled(path){
  libraries??=loadLibraries().catch(error=>{libraries=undefined;throw error;});
  const sources=await libraries;
  return Object.hasOwn(sources,path)?new TextEncoder().encode(sources[path]):undefined;
}
async function loadLibraries(){
  if(!metadata.libraries)throw new Error('Rebuild the self-hosted compiler to enable bundled modules');
  const response=await fetch(new URL('./selfhost/libraries.json',import.meta.url),{cache:'no-cache'});
  if(!response.ok)throw new Error(`Could not load bundled modules (${response.status})`);
  const bytes=await response.arrayBuffer();
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==metadata.libraries.sha256)throw new Error('Bundled module hash mismatch; reload to obtain a consistent build');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
async function load(){
  const metadataResponse=await fetch(new URL('./selfhost/build.json',import.meta.url),{cache:'no-cache'});
  if(!metadataResponse.ok)throw new Error(`Could not load self-hosted compiler metadata (${metadataResponse.status})`);
  metadata=await metadataResponse.json();
  if(metadata.schema!=='walz-playground-selfhost-v1'||metadata.binaryEquality!==true||metadata.stage1Sha256!==metadata.sha256)
    throw new Error('Invalid self-hosted compiler build metadata');
  const response=await fetch(new URL('./selfhost/compiler.wasm',import.meta.url),{cache:'no-cache'});
  if(!response.ok)throw new Error(`Could not load the self-hosted compiler (${response.status})`);
  const binary=await response.arrayBuffer();
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',binary))].map(n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==metadata.sha256)throw new Error('Self-hosted compiler hash mismatch; reload to obtain a consistent build');
  return openStage(binary);
}
