import test from 'node:test';import assert from 'node:assert/strict';import {readFile}from'node:fs/promises';
import {resourcePoliciesFromBindings}from'./selfhost/resource-policy.mjs';
test('native WIT BindingPolicy metadata maps to explicit resource ports',async()=>{
 const policy=JSON.parse(await readFile('tests/component-fixtures/native-borrows.json'));
 assert.deepEqual(resourcePoliciesFromBindings(policy).map(({identity,operation,params,result,suspends})=>({identity,operation,params,result,suspends})),[
  {identity:'test:borrow-lifetimes/host/file',operation:1,params:[],result:3,suspends:0},
  {identity:'test:borrow-lifetimes/host/file',operation:2,params:[4],result:1,suspends:1},
  {identity:'test:borrow-lifetimes/host/file',operation:3,params:[1],result:0,suspends:0},
 ]);
 for(const patch of [{result:'(borrow file)'},{params:['(resource file)']},{suspends:'false'},{resource:{kind:'file',operation:'new'}},{params:['i32','(borrow file)']}]){
  assert.throws(()=>resourcePoliciesFromBindings({imports:[{...policy.imports[0],...patch}]}));
 }
});
