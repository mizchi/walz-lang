// v21: check-only explicit native exception paths for resource lifetimes.
import {resourceSourcePrograms,resourceSourceProjects} from './resource-source.mjs';
import {event as e} from './resource-loans.mjs';
const scoped=resourceSourcePrograms[0][1];
const unit='(@using $f (call $make) (throw $Failure))';
const module=(body,extra='')=>scoped.replace('(@using $f (call $make) (call $read $f))',body).replace('(func $main',`(tag $Failure) ${extra} (func $main`);
const caught=body=>`(block (result i32) (block $caught (try_table (catch $Failure $caught) ${body})) 42)`;
export const resourceExceptionalPrograms=[
 ['using-throw',module(unit),[true]],
 ['using-caught-throw',module(caught(unit)),[false]],
 ['borrowed-throw-helper',module(caught('(@using $f (call $make) (drop (call $fail $f)))'),'(func $fail (param $f (@borrow $File)) (result i32) (block (result i32) (drop (call $read $f)) (throw $Failure)))'),[false]],
 ['borrowed-throw-escapes',module('(@using $f (call $make) (call $fail $f))','(func $fail (param $f (@borrow $File)) (result i32) (throw $Failure))'),[true]],
 ['nested-using-throw',module(caught(`(@using $outer (call $make) ${unit})`)),[false]],
 ['both-completions',module(`(if (result i32) 1 (then 42) (else ${unit}))`),[false,true]],
 ['unmatched-tag',module(`(block $caught (try_table (catch $Other $caught) ${unit}))`,'(tag $Other)').replace('(func $main (result i32)','(func $main'),[true]],
 ['catch-all-throw',module(caught(unit).replace('(catch $Failure $caught)','(catch_all $caught)')),[false]],
 ['nested-catch',module(caught(`(block $inner (try_table (catch $Other $inner) ${unit}))`),'(tag $Other)'),[false]],
 ['catch-then-owner-close',module('(@let $x (call $make) (block (result i32) (block $caught (try_table (catch $Failure $caught) (throw $Failure))) (@resource.close (@move $x)) 42))'),[false]],
 ['owned-result-or-throw',module('(@using $f (call $new) (call $read $f))','(func $new (result (@resource $File)) (if (result (@resource $File)) 1 (then (call $make)) (else (throw $Failure))))'),[false,true]],
 ['close-result-or-throw',module('(block (result i32) (@resource.close (call $new)) 42)','(func $new (result (@resource $File)) (if (result (@resource $File)) 1 (then (call $make)) (else (throw $Failure))))'),[false,true]],
 ['condition-or-throw',module('(if (result i32) (call $condition) (then 42) (else 43))','(func $condition (result i32) (if (result i32) 1 (then 1) (else (throw $Failure))))'),[false,true]],
 ['last-argument-throw',module(caught('(drop (call $sink 1 (throw $Failure)))'),'(func $sink (param $a i32) (param $b i32) (result i32) (+ $a $b))'),[false]],
 ['binary-last-throw',module(caught('(drop (block (result i32) (+ 1 (throw $Failure))))')),[false]],
];
const start=[e(0,0,7),e(3,0),e(4,0,0,0)],end=[e(6,0,0),e(14,0),e(11,0),e(2,0,7),e(12)];
export const resourceExceptionalLoanCases=[
 ['exception-resolves',[...start,...end],true],
 ['exception-after-suspend',[...start,e(7,0),...end],true],
 ['exception-races-cancel',[...start,e(8,0),...end],true],
 ['exception-live-borrow',[...start,e(14,0),e(12)],false],
 ['exception-still-lent',[...start,...end.slice(0,2),e(2,0,7),e(12)],false],
 ['exception-move-before-resolution',[...start,...end.slice(0,2),e(1,0,1,7),e(12)],false],
 ['exception-no-resolution',[...start,...end.slice(0,2),e(12)],false],
 ['exception-then-normal',[...start,...end.slice(0,2),e(9,0),e(12)],false],
 ['exception-then-cancel',[...start,...end.slice(0,2),e(10,0),e(12)],false],
 ['exception-without-call',[e(14,0),e(12)],false],
 ['exception-bad-fields',[e(3,0),e(14,0,1),e(12)],false],
];
export const resourceExceptionalInvalid=[
 ['throw-leaks-owner',module('(@let $x (call $make) (throw $Failure))'),227],
 ['throw-leaks-owned-param',module('42','(func $fail (param $x (@resource $File)) (throw $Failure))'),227],
 ['throw-pending-owner',module('(@let $x (call $make) '+caught('(call $sink (@move $x) (throw $Failure))')+')','(func $sink (param $x (@resource $File)) (param $n i32) (@resource.close (@move $x)))'),227],
 ['throw-unknown-tag',module('(throw $Missing)'),230],
 ['tag-payload-closed',module('42','(tag $Payload (param i32))'),230],
 ['tag-duplicate',module('42','(tag $Failure)'),206],
 ['catch-unknown-tag',module(caught('(nop)').replace('(catch $Failure $caught)','(catch $Missing $caught)')),230],
 ['catch-unknown-label',module(caught(unit).replace('(catch $Failure $caught)','(catch $Failure $missing)')),229],
 ['catch-own-label',module('(try_table $self (result i32) (catch $Failure $self) 42)'),229],
 ['catch-numeric-closed',module(caught(unit).replace('(catch $Failure $caught)','(catch $Failure 0)')),229],
 ['catch-payload-destination',module('(block $caught (result i32) (try_table (result i32) (catch $Failure $caught) 42))'),229],
 ['catch-ref-closed',module(caught(unit).replace('(catch $Failure $caught)','(catch_ref $Failure $caught)')),230],
 ['catch-malformed',module(caught(unit).replace('(catch $Failure $caught)','(catch $Failure $caught $extra)')),104],
 ['caught-throw-effect',module(caught(unit)).replace('(func $main (result i32)','(func $main (result i32) (@effect host reads writes allocates suspends)'),123],
 ['caller-label-not-visible',module(caught('(call $bad)'),' (func $bad (try_table (catch $Failure $caught) (throw $Failure)))'),229],
 ['dead-tail-closed',module('(block (result i32) (throw $Failure) $missing)'),230],
 ['dead-argument-closed',module(caught('(drop (call $sink (throw $Failure) $missing))'),'(func $sink (param $a i32) (param $b i32) (result i32) (+ $a $b))'),230],
 ['constant-hidden-throw',module('(i32.const (throw $Failure))'),104],
 ['constant-variable',module('(@let $x (type i32) 42 (i32.const $x))'),104],
 ['throw-unit-block-result',module('(block (throw $Failure))'),110],
 ['throw-unit-call-result',module('(call $fail)','(func $fail (throw $Failure))'),110],
 ['throw-unit-control-drop',module('(drop (block (throw $Failure)))'),227],
 ['throw-call-operand-result',module('(call $sink (throw $Failure))','(func $sink (param $x i32) (result i64) (i64.const 42))'),110],
];
export const resourceExceptionalProjects=[
 ['resource-library-throw',[
  ['main.walz','(module (@use "./file.walz" (func $new) (func $fail) (tag $Failure)) (func $main (result i32) '+caught('(@using $f (call $new) (drop (call $fail $f)))')+'))'],
  ['file.walz',resourceSourceProjects[0][1][1][1].replace('(@lib','(@lib (@export (tag $Failure) (func $fail)) (tag $Failure)').replace('(func $new (result','(func $fail (param $f (@borrow $File)) (result i32) (throw $Failure)) (func $new (result')],
 ]],
];
const native=(body,extra='')=>`(module (tag $Failure (export "error")) ${extra} (func $main (export "f") (result i32) ${body}))`;
export const resourceNativeWitnesses=[
 ['using-throw',native('(throw $Failure)'),true,'throw'],
 ['using-caught-throw',native('(block (result i32) (block $caught (try_table (catch $Failure $caught) (throw $Failure))) (i32.const 42))'),true,42],
 ['catch-all-throw',native('(block (result i32) (block $caught (try_table (catch_all $caught) (throw $Failure))) (i32.const 42))'),true,42],
 ['throw-unit-block-result',native('(block (throw $Failure))'),false],
 ['throw-unit-call-result',native('(call $fail)','(func $fail (throw $Failure))'),false],
 ['throw-call-operand-result',native('(call $sink (throw $Failure))','(func $sink (param i32) (result i64) (i64.const 42))'),false],
 ['catch-own-label',native('(try_table $self (result i32) (catch $Failure $self) (i32.const 42))'),false],
 ['catch-payload-destination',native('(block $caught (result i32) (try_table (result i32) (catch $Failure $caught) (i32.const 42)))'),false],
];
