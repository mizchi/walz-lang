// Core-import corpus v13. Hosts below are test fixtures, never compiler fallbacks.
export const importPrograms=[
  ['core-import-i32','(module (import "h" "inc" (func $inc (param i32) (result i32))) (func (export "f") (result i32) (call $inc 41)))',42],
  ['core-import-unit','(module (import "h" "sink" (func $sink (param i64))) (func (export "f") (result i32) (block (result i32) (call $sink (i64.const 41)) (i32.const 42))))',42],
  ['core-import-i64' ,'(module (import "h" "wide" (func $wide (param i64) (result i64))) (func (export "f") (result i64) (call $wide (i64.const 41))))',42n],
  ['core-import-export','(module (import "h" "answer" (func $answer (result i32))) (export "f" (func $answer)))',42],
  ['core-import-inline','(module (func $answer (import "h" "answer") (export "f") (result i32)))',42],
  ['core-import-indices','(module (import "h" "inc" (func (param i32) (result i32))) (import "h" "answer" (func (result i32))) (func (export "f") (result i32) (i32.add (call 0 0) (call 1))))',43],
  ['core-import-duplicate-field','(module (import "h" "inc" (func $a (param i32) (result i32))) (import "h" "inc" (func $b (param i32) (result i32))) (func (export "f") (result i32) (call $b (call $a 40))))',42],
  ['core-import-gc','(module (type $R (struct (field i32))) (import "h" "id" (func $id (param (ref $R)) (result (ref $R)))) (func (export "f") (result i32) (struct.get $R 0 (call $id (struct.new $R 42)))))',42],
  ['core-import-unicode','(module (import "日本語" "答え" (func $answer (result i32))) (func (export "f") (result i32) (call $answer)))',42],
  ['core-import-shorthand','(module (import "h" "inc" (func $inc (param i32) (result i32))) (func $entry (export "f") (result i32) (@let $x (type i32) 41 (call $inc $x))))',42],
];
export const importInvalid=[
  ['core-import-memory','(module (import "h" "memory" (memory 1)))',228],
  ['core-import-missing-name','(module (import "h" (func $f)))',228],
  ['core-import-non-string','(module (import h "f" (func $f)))',228],
  ['core-import-invalid-utf8','(module (import "\\ff" "f" (func $f)))',108],
  ['core-import-body','(module (import "h" "f" (func $f (nop))))',228],
  ['core-import-local','(module (import "h" "f" (func $f (local i32))))',228],
  ['core-import-effect-contract','(module (import "h" "f" (func $f (@effect pure))))',228],
  ['core-import-duplicate-clause','(module (func $f (import "h" "a") (import "h" "b")))',228],
  ['core-import-duplicate-function','(module (import "h" "f" (func $f)) (func $f (nop)))',102,201],
  ['core-import-after-definition','(module (func $f) (import "h" "f" (func $i)))',228],
  ['core-import-wrong-operand','(module (import "h" "f" (func $f (param i64))) (func (call $f (i32.const 1))))',110],
  ['core-import-effect-pure','(module (import "h" "f" (func $f)) (func (@effect pure) (call $f)))',123],
  ['core-import-effect-unreachable','(module (import "h" "f" (func $f)) (func (@effect pure) (block (unreachable) (call $f))))',123],
  ['core-import-effect-transitive' ,'(module (import "h" "f" (func $f)) (func $g (call $f)) (func (@effect reads writes allocates) (call $g)))',123],
  ['core-import-owned-boundary','(module (@use "walz:core" (type $box)) (import "h" "f" (func $f)) (func (@let $x (@box.new i32 42) (block (call $f) (@box.close (@move $x))))))',228],
];
export function importHost(){return {h:{inc:x=>x+1,wide:x=>x+1n,answer:()=>42,id:x=>x,sink:()=>{}},'日本語':{'答え':()=>42}};}
export const importProjects=[
 ['core-import-selected-library',[
  ['main.walz','(module (@use "./lib.walz" (func $inc)) (func $entry (export "f") (result i32) (call $inc 41)))'],
  ['lib.walz','(@lib (@export (func $inc)) (import "h" "inc" (func $inc (param i32) (result i32))) (import "absent" "unused" (func $unused)))'],
 ],42,1],
 ['core-import-distinct-libraries',[
  ['main.walz','(module (@use "./a.walz" (func $answer $left)) (@use "./b.walz" (func $answer $right)) (func $entry (export "f") (result i32) (+ (call $left 0) (call $right))))'],
  ['a.walz','(@lib (@export (func $answer)) (import "h" "inc" (func $answer (param i32) (result i32))))'],
  ['b.walz','(@lib (@export (func $answer)) (import "h" "answer" (func $answer (result i32))))'],
 ],43,2],
];
