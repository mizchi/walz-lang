import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile} from 'node:fs/promises';
import {resolve,join,extname,sep} from 'node:path';
import {buildNative} from './build-native.mjs';
import {buildCanonicalBorrows} from './testing/canonical-borrows.mjs';
await mkdir('target',{recursive:true});
const directory=await mkdtemp(resolve('target/native-borrow-browser-'));
await buildNative('tests/component-fixtures/native-borrows.walz','tests/component-fixtures/native-borrows.wit',join(directory,'walz'),
  {bindings:'tests/component-fixtures/native-borrows.json'});
await buildCanonicalBorrows(join(directory,'canonical'));
const port=Number(process.env.WALZ_NATIVE_BORROW_PORT??41758);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('port must be 1..65535');
createServer(async(request,response)=>{
  const path=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
  if(path==='/'){response.writeHead(200,{'content-type':'text/html'}).end('<!doctype html><title>Native borrow checks</title>');return;}
  const file=resolve(directory,'.'+path);
  if(!file.startsWith(directory+sep)){response.writeHead(403).end();return;}
  try{const bytes=await readFile(file);response.writeHead(200,{'content-type':extname(file)==='.wasm'?'application/wasm':'text/javascript'}).end(bytes);}
  catch{response.writeHead(404).end();}
}).listen(port,'127.0.0.1',()=>console.log(`Native borrow fixtures: ${directory}`));
