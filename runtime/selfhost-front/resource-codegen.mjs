// v23: executable synchronous Core resource programs, with explicit policies.
import {resourceSourcePrograms,resourceSourcePolicy,resourceSourceProjects} from './resource-source.mjs';
export const resourceCorePolicy=resourceSourcePolicy.map(p=>({...p,suspends:0}));
const base=resourceSourcePrograms[0][1];
const module=(body,extra='')=>base.replace('(@using $f (call $make) (call $read $f))',body)
 .replace('(func $main',extra+' (func $main').replace('(func $main (result i32)','(func $main (export "f") (result i32)');
export const resourceCorePrograms=[
 ['using',module('(@using $f (call $make) (call $read $f))'),42],
 ['move-into-using',module('(@let $x (call $make) (@using $f (@move $x) (call $read $f)))'),42],
 ['owned-helper',module('(@using $f (call $new) (call $read $f))','(func $new (result (@resource $File)) (call $make))'),42],
 ['borrow-helper',module('(@using $f (call $make) (call $get $f))','(func $get (param $f (@borrow $File)) (result i32) (call $read $f))'),42],
 ['nested-using',module('(@using $a (call $make) (@using $b (call $make) (call $read $b)))'),42],
 ['explicit-close',module('(@let $x (call $make) (block (result i32) (@resource.close (@move $x)) 42))'),42],
 ['guest-caught-throw',module('(block (result i32) (block $caught (try_table (catch $Failure $caught) (@using $f (call $make) (throw $Failure)))) 42)','(tag $Failure)'),42],
 ['borrow-reuse-after-catch',module('(@using $f (call $make) (block (result i32) (block $caught (try_table (catch $Failure $caught) (throw $Failure))) (call $read $f)))','(tag $Failure)'),42],
 ['catch-exits-using',module('(block (result i32) (block $caught (@using $f (call $make) (try_table (catch $Failure $caught) (throw $Failure)))) 42)','(tag $Failure)'),42],
 ['catch-exits-two-usings',module('(block (result i32) (block $caught (@using $a (call $make) (@using $b (call $make) (try_table (catch $Other $caught) (catch $Failure $caught) (throw $Failure))))) 42)','(tag $Failure) (tag $Other)'),42],
 ['uncaught-throw',module('(@using $f (call $make) (throw $Failure))','(tag $Failure)'),'throw'],
 ['scalar-let',module('(@using $f (call $make) (@let $n (type i32) (call $read $f) (+ $n 1)))'),43],
];
resourceCorePrograms.push(['i64',resourceCorePrograms[0][1].replaceAll('(result i32)','(result i64)'),42n]);
export const resourceCoreInvalid=[
 ['host-leaks-lexical-owner',module('(@let $lost (call $make) (@using $f (call $make) (block (result i32) (drop (call $read $f)) (@resource.close (@move $lost)) 42)))'),227],
 ['factory-leaks-lexical-owner',module('(@let $lost (call $make) (@using $f (call $make) (block (result i32) (@resource.close (@move $lost)) 42)))'),227],
 ['destructor-leaks-lexical-owner',module('42','(func $bad (param $lost (@resource $File)) (param $other (@resource $File)) (block (@resource.close (@move $other)) (@resource.close (@move $lost))))'),227],
 ['raw-owned-export',module('42','(func $leak (export "leak") (result (@resource $File)) (call $make))'),228],
 ['raw-borrow-export',module('42','(func $read-public (export "read") (param $f (@borrow $File)) (result i32) (call $read $f))'),228],
 ['forged-handle',module('(@using $f (@resource.new $File 7) (call $read $f))'),230],
 ['bounded-throw-effect',module('(@using $f (call $make) (call $read $f))').replace('(export "f") (result i32)','(export "f") (result i32) (@effect host reads writes allocates)'),123],
];
export const resourceCoreProjects=[
 ['selected-library',resourceSourceProjects[0][1].map(([path,source])=>[path,path==='main.walz'?source.replace('(func $main','(func $main (export "f")'):source]),42],
 ['reexported-library',resourceSourceProjects[1][1].map(([path,source])=>[path,path==='main.walz'?source.replace('(func $main','(func $main (export "f")'):source]),42],
];
resourceCorePrograms.push(
 ['catch-all-exits-using',module('(block (result i32) (block $caught (@using $f (call $make) (try_table (catch_all $caught) (drop (call $read $f))))) 42)'),42,['read']],
 ['catch-all-exits-two-usings',module('(block (result i32) (block $caught (@using $a (call $make) (@using $b (call $make) (try_table (catch_all $caught) (drop (call $read $b)))))) 42)'),42,['read']],
 ['catch-all-around-using',module('(block (result i32) (block $caught (try_table (catch_all $caught) (@using $f (call $make) (drop (call $read $f))))) 42)'),42,['read','factory-1','factory-2','close']],
 ['catch-retains-outer-using',module('(@using $a (call $make) (block (result i32) (block $caught (@using $b (call $make) (try_table (catch_all $caught) (drop (call $read $b))))) 42))'),42,['read']],
 ['duplicate-import-binding',module('(@using $f (call $make) (call $read-again $f))','(import "files" "read" (func $read-again (param $f (@borrow $File)) (result i32)))'),42],
 ['hygienic-local',module('(@let $__resource.0 (type i32) 1 (@using $f (call $make) (+ $__resource.0 (call $read $f))))'),43],
 ['owned-branch-helper',module('(@using $f (call $new) (call $read $f))','(func $new (result (@resource $File)) (if (result (@resource $File)) 1 (then (call $make)) (else (call $make))))'),42],
 ['scalar-parameter',module('(@using $f (call $make) (call $add 1 (call $read $f)))','(func $add (param $a i32) (param $b i32) (result i32) (+ $a $b))'),43],
);
resourceCoreInvalid.push(
 ['loop-is-closed',module('(@using $f (call $make) (@loop $again (result i32) (@recur $again)))'),230],
 ['borrow-escapes-through-helper',module('42','(func $escape (param $f (@borrow $File)) (result (@borrow $File)) $f)'),227],
 ['untrusted-side-effect',module('42','(import "unknown" "side-effect" (func $untrusted))'),228],
 ['hidden-unreachable-owner',module('(block (result i32) (throw $Failure) (call $make))','(tag $Failure)'),230],
);
resourceCoreInvalid.push(
 ['unknown-top-level-atom',module('42').replace('(module','(module unexpected'),230],
 ['late-signature',module('42','(func $late (result i32) $x (param $x i32))'),104],
);
resourceCorePrograms.push(
 ['unit-result',module('(@using $f (call $make) (nop))').replace('(export "f") (result i32)','(export "f")'),'unit'],
 ['owned-argument',module('(@let $f (call $make) (block (result i32) (call $dispose (@move $f)) 42))','(func $dispose (param $f (@resource $File)) (@resource.close (@move $f)))'),42],
);
