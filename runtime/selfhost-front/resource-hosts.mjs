// v22: supplied, non-trapping host protocols; checker transports are independent.
import {resourceSourcePrograms,resourceSourceProjects} from './resource-source.mjs';
const ev=op=>({op,a:0,b:0,c:0,start:0,end:0});
export const hostPath=(kind,ops)=>({kind,events:ops.map(ev)});
const normal=hostPath(0,[7,6,9,11]),failure=hostPath(1,[7,6,14,11]);
const cancel=hostPath(2,[7,8,7,6,10,11]),race=hostPath(0,[7,8,6,9,11]);
export const coreHostContracts=[{module:'files',name:'read',abi:0,paths:[normal,failure]}];
export const nativeHostContracts=[{module:'files',name:'read',abi:1,paths:[normal,cancel,race]}];
const base=resourceSourcePrograms[0][1];
const body=(text,extra='')=>base.replace('(@using $f (call $make) (call $read $f))',text).replace('(func $main',`${extra} (func $main`);
const caught=clause=>body(`(block (result i32) (block $caught (try_table ${clause} (@using $f (call $make) (drop (call $read $f))))) 42)`,'(tag $Failure)');
export const resourceHostPrograms=[
 ['core-host-failure',base,coreHostContracts,[0,2]],
 ['core-host-catch-all',caught('(catch_all $caught)'),coreHostContracts,[0]],
 ['core-host-specific-catch',caught('(catch $Failure $caught)'),coreHostContracts,[0,2]],
 ['native-host-cancel',base,nativeHostContracts,[0,3]],
 ['native-cancel-bypasses-catch',caught('(catch_all $caught)'),nativeHostContracts,[0,3]],
 ['native-nested-using',body('(@using $outer (call $make) (@using $inner (call $make) (call $read $inner)))'),nativeHostContracts,[0,3]],
 ['native-borrowed-helper',body('(@using $f (call $make) (call $get $f))','(func $get (param $f (@borrow $File)) (result i32) (call $read $f))'),nativeHostContracts,[0,3]],
 ['native-scalar-cancel',body('(@using $f (call $make) (block (result i32) (call $yield) (call $read $f)))'),[
  {module:'clock',name:'yield',abi:1,paths:[hostPath(0,[7,9,11]),hostPath(2,[7,8,7,10,11])]},
 ],[0,3]],
 ['native-only-cancel',base,[{...nativeHostContracts[0],paths:[cancel]}],[3]],
 ['core-only-failure',base,[{...coreHostContracts[0],paths:[failure]}],[2]],
 ['native-return-race',base,[{...nativeHostContracts[0],paths:[race]}],[0]],
 ['native-bounded-effects',base.replace('(func $main (result i32)','(func $main (result i32) (@effect host reads writes allocates suspends)'),nativeHostContracts,[0,3]],
 ['native-cancel-or-tag',body('(@using $f (call $make) (block (result i32) (drop (call $read $f)) (throw $Failure)))','(tag $Failure)'),nativeHostContracts,[1,3]],
];
export const resourceHostInvalid=[
 ['core-host-leak',body('(@let $f (call $make) (block (result i32) (drop (call $read $wrong)) (@resource.close (@move $f)) 42))'),coreHostContracts,112],
 ['native-cancel-leak',body('(@let $lost (call $make) (@using $f (call $make) (block (result i32) (drop (call $read $f)) (@resource.close (@move $lost)) 42)))'),nativeHostContracts,227],
 ['core-failure-leak',body('(@let $lost (call $make) (@using $f (call $make) (block (result i32) (drop (call $read $f)) (@resource.close (@move $lost)) 42)))'),coreHostContracts,227],
 ['host-failure-effect',caught('(catch_all $caught)').replace('(func $main (result i32)','(func $main (result i32) (@effect host reads writes allocates suspends)'),coreHostContracts,123],
 ...[['native',nativeHostContracts],['core',coreHostContracts]].map(([name,contracts])=>[
  name+'-pending-owned-argument',body('(@let $x (call $make) (@using $f (call $make) (call $consume (@move $x) (call $read $f))))',
   '(func $consume (param $x (@resource $File)) (param $n i32) (result i32) (block (result i32) (@resource.close (@move $x)) $n))'),contracts,227,
 ]),
];
const bad=(name,path,code=228)=>[name,[{...nativeHostContracts[0],paths:[normal,path]}],code];
export const resourceHostContractInvalid=[
 bad('return-with-borrow',hostPath(0,[7,9,11])),
 bad('cancel-with-borrow',hostPath(2,[7,8,10,11])),
 bad('cancel-without-request',hostPath(2,[7,6,10,11])),
 bad('cancel-without-resolution',hostPath(2,[7,8,6,10])),
 bad('claim-cancel-with-return',hostPath(2,[7,8,6,9,11])),
 bad('native-cannot-catch-trap',hostPath(1,[7,6,14,11])),
 bad('trap-is-not-a-completion',hostPath(3,[7,6,14,11])),
 bad('no-owned-operations',hostPath(0,[0,6,9,11])),
 bad('no-source-spans',{...normal,events:normal.events.map(e=>({...e,end:1}))}),
 bad('no-foreign-task',{...normal,events:normal.events.map(e=>({...e,a:1}))}),
 ['core-is-not-native-cancel',[{...coreHostContracts[0],paths:[cancel]}],228],
 ['unknown-abi',[{...nativeHostContracts[0],abi:2}],228],
 ['unknown-host-port',[{...nativeHostContracts[0],name:'unknown'}],228],
 ['duplicate-host-port',[...nativeHostContracts,...nativeHostContracts],228],
 ['factory-contract-closed',[{...nativeHostContracts[0],name:'make'}],228],
 ['destructor-contract-closed',[{...nativeHostContracts[0],name:'close'}],228],
 ['empty-host-paths',[{...nativeHostContracts[0],paths:[]}],228],
 bad('host-event-budget',hostPath(0,Array(32).fill(7).concat([6,9,11])),150),
 ['host-path-budget',[{...nativeHostContracts[0],paths:Array(9).fill(normal)}],150],
 ['host-port-budget',Array(257).fill(nativeHostContracts[0]),150],
 ['host-name-budget',[{...nativeHostContracts[0],name:'n'.repeat(65537)}],150],
];
export const resourceHostProjects=[
 ['resource-library-cancel',resourceSourceProjects[0][1],nativeHostContracts],
 ['resource-library-failure',resourceSourceProjects[1][1],coreHostContracts],
];
export const resourceHostCanonical=[
 [0,hostPath(0,[6,9,11]),true],
 [1,hostPath(0,[9,11]),false],
 [2,normal,true],
 [3,hostPath(0,[7,2,6,9,11]),false],
 [4,hostPath(2,[7,8,10,11]),false],
 [5,hostPath(2,[7,8,6,10,11]),true],
 [6,hostPath(2,[7,8,7,2,6,10,11]),false],
 [7,cancel,true],
];
