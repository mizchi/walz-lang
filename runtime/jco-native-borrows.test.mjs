import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeBorrowCaptures} from './jco-native-borrows.mjs';

// Model the pinned handle encoding, with independently controlled host work and
// canonical handle retirement. Capture cleanup must never act as resource.drop.
function fixture(dropBorrow=true){
  return `async function read(arg0){
    let handle0;
    const rep=7;
    captureTable0.set(rep,arg0);
    handle0=rscTableCreateBorrow(handleTable0,rep,0);
    const value=await host();
    ${dropBorrow?'handleTable0[handle0*2]=T_FLAG;handleTable0[handle0*2+1]=0;':''}
    return value;
  }`;
}

for(const owned of [false,true])test(`capture cleanup preserves ${owned?'an existing owner':'an in-flight borrow'}`,async()=>{
  const source=nativeBorrowCaptures(fixture()),captures=new Map(),table=[];
  const T_FLAG=1<<30,T_OWN=2**32,object={},pending=Promise.withResolvers();
  if(owned){captures.set(7,object);table[2]=0;table[3]=T_OWN+7;}
  const create=(table,rep,scope)=>{const handle=owned?2:1;table[handle*2]=scope;table[handle*2+1]=rep;return handle;};
  const run=Function('captureTable0','handleTable0','T_FLAG','T_OWN','rscTableCreateBorrow','host',`${source};return read;`)
    (captures,table,T_FLAG,T_OWN,create,()=>pending.promise);
  const result=run(object);assert.equal(captures.get(7),object);
  pending.resolve(42);assert.equal(await result,42);
  assert.equal(captures.has(7),owned,'only registrations without live canonical handles may retire');
  assert.equal(nativeBorrowCaptures(source),source,'compatibility adaptation is idempotent');
});

test('returning or rejecting does not retire a still-live canonical handle',async()=>{
  for(const reject of [false,true]){
    const captures=new Map(),table=[],object={},pending=Promise.withResolvers();
    const source=nativeBorrowCaptures(fixture(false));
    const run=Function('captureTable0','handleTable0','T_FLAG','T_OWN','rscTableCreateBorrow','host',`${source};return read;`)
      (captures,table,1<<30,2**32,(table,rep)=>{table[2]=0;table[3]=rep;return 1;},()=>pending.promise);
    const result=run(object);
    if(reject){pending.reject(new Error('cancel requested'));await assert.rejects(result,/cancel requested/);}
    else{pending.resolve(42);await result;}
    assert.equal(captures.get(7),object,'settlement alone does not establish that a canonical loan has ended');
  }
});

test('resource capture identity is independent of component handle-table indices',async()=>{
  const captures=new Map(),table=[],object={};
  const source=nativeBorrowCaptures(fixture().replaceAll('handleTable0','handleTable2'));
  const run=Function('captureTable0','handleTable2','T_FLAG','T_OWN','rscTableCreateBorrow','host',`${source};return read;`)
    (captures,table,1<<30,2**32,(table,rep)=>{table[2]=0;table[3]=rep;return 1;},async()=>42);
  assert.equal(await run(object),42);assert.equal(captures.size,0);
});
