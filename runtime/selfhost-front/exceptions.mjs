// Exception foundation v14: native EH, not legacy try/catch or @try macros.
const module=body=>`(module (tag $E (param i32)) (func $f (export "f") (result i32) ${body}))`;
export const exceptionPrograms=[
 ['eh-catch-i32',module('(block $h (result i32) (try_table (result i32) (catch $E $h) (throw $E (i32.const 42))))'),42],
 ['eh-normal',module('(block $h (result i32) (try_table (result i32) (catch $E $h) (i32.const 42)))'),42],
 ['eh-numeric-function-label',module('(try_table (result i32) (catch 0 0) (throw 0 (i32.const 42)))'),42],
 ['eh-empty-tag','(module (tag $E) (func $f (export "f") (result i32) (block (result i32) (block $h (try_table (catch $E $h) (throw $E))) (i32.const 42))))',42],
 ['eh-catch-all',module('(block (result i32) (block $h (try_table (catch_all $h) (throw $E (i32.const 1)))) (i32.const 42))'),42],
 ['eh-callee-throw','(module (tag $E (param i32)) (func $raise (result i32) (throw $E (i32.const 42))) (func $f (export "f") (result i32) (block $h (result i32) (try_table (result i32) (catch $E $h) (call $raise)))))',42],
 ['eh-nested-distinct-tags','(module (tag $A (param i32)) (tag $B (param i32)) (func $f (export "f") (result i32) (block $b (result i32) (try_table (result i32) (catch $B $b) (block $a (result i32) (try_table (result i32) (catch $A $a) (throw $B (i32.const 42))))))))',42],
 ['eh-gc-payload','(module (type $R (struct (field i32))) (tag $E (param (ref $R))) (func $f (export "f") (result i32) (struct.get $R 0 (block $h (result (ref $R)) (try_table (result (ref $R)) (catch $E $h) (throw $E (struct.new $R (i32.const 42))))))))',42],
 ['eh-rethrow-reference','(module (tag $E) (func $f (export "f") (result i32) (block (result i32) (block $done (try_table (catch $E $done) (throw_ref (block $exn (result (ref exn)) (try_table (result (ref exn)) (catch_all_ref $exn) (throw $E)))))) (i32.const 42))))',42],
 ['eh-catch-ref','(module (tag $E) (func $f (export "f") (result i32) (block (result i32) (block $done (try_table (catch $E $done) (throw_ref (block $exn (result (ref exn)) (try_table (result (ref exn)) (catch_ref $E $exn) (throw $E)))))) (i32.const 42))))',42],
 ['eh-null-exn-traps','(module (func $f (export "f") (result i32) (throw_ref (ref.null exn))))','trap'],
 ['eh-try-table-own-label-in-body',module('(block $h (result i32) (try_table $try (result i32) (catch $E $h) (br $try (i32.const 42))))'),42],
 ['eh-explicit-tag-export','(module (tag $E (export "error") (param i32)) (func $f (export "f") (result i32) (i32.const 42)))',42],
 ['eh-tag-function-namespaces','(module (tag $same (param i32)) (func $same (result i32) (throw $same (i32.const 42))) (func $f (export "f") (result i32) (block $h (result i32) (try_table (result i32) (catch $same $h) (call $same)))))',42],
 ['eh-with-let','(module (tag $E (param i32)) (func $f (export "f") (result i32) (@let $x (type i32) 42 (block $h (result i32) (try_table (result i32) (catch $E $h) (throw $E $x))))))',42],
];
exceptionPrograms.push(
 ['eh-traps-escape-catch-all','(module (func $crash (result i32) (unreachable)) (func $f (export "f") (result i32) (block (result i32) (block $done (try_table (catch_all $done) (drop (call $crash)))) (i32.const 42))))','trap'],
 ['eh-null-throw-ref-escapes-catch-all','(module (func $f (export "f") (result i32) (block (result i32) (block $done (try_table (catch_all $done) (throw_ref (ref.null exn)))) (i32.const 42))))','trap'],
 ['eh-external-tag-export','(module (tag $E) (export "error" (tag $E)) (func $f (export "f") (result i32) (i32.const 42)))',42],
 ['eh-multiple-payload-catch-all','(module (tag $E (param i32 i64)) (func $f (export "f") (result i32) (block (result i32) (block $done (try_table (catch_all $done) (throw $E (i32.const 1) (i64.const 2)))) (i32.const 42))))',42],
 ['eh-generic-function','(module (tag $E (param i32)) (func $raise (@type.params $T) (result i32) (throw $E 42)) (func $f (export "f") (result i32) (block $done (result i32) (try_table (result i32) (catch $E $done) (call $raise<i64>)))))',42],
);
export const exceptionProjects=[
 ['eh-selected-tag',[
  ['main.walz','(module (@use "./lib.walz" (tag $E $Error) (func $raise)) (func $f (export "f") (result i32) (block $h (result i32) (try_table (result i32) (catch $Error $h) (call $raise)))))'],
  ['lib.walz','(@lib (@export (tag $E) (func $raise)) (tag $E (param i32)) (func $raise (result i32) (throw $E 42)))'],
 ],42],
];
export const exceptionInvalid=[
 ['eh-unknown-tag',module('(throw $missing (i32.const 42))'),230],
 ['eh-throw-arity',module('(throw $E)'),106],
 ['eh-throw-type',module('(throw $E (i64.const 42))'),110],
 ['eh-catch-type',module('(block $h (try_table (catch $E $h) (throw $E (i32.const 42))))'),110],
 ['eh-own-catch-label',module('(try_table $self (result i32) (catch $E $self) (throw $E (i32.const 42)))'),112],
 ['eh-unknown-catch-tag',module('(block $h (result i32) (try_table (result i32) (catch $missing $h) (i32.const 42)))'),230],
 ['eh-catch-all-type',module('(block $h (result i32) (try_table (result i32) (catch_all $h) (i32.const 42)))'),110],
 ['eh-catch-ref-type',module('(block $h (result i32) (try_table (result i32) (catch_ref $E $h) (i32.const 42)))'),110],
 ['eh-unknown-kind',module('(try_table (catch_bad 0) (i32.const 42))'),229],
 ['eh-late-clause',module('(block $h (result i32) (try_table (result i32) (i32.const 42) (catch $E $h)))'),229],
 ['eh-tag-result','(module (tag $E (result i32)))',229],
 ['eh-tag-type-use','(module (tag $E (type 0)))',229,201],
 ['eh-duplicate-tag','(module (tag $E) (tag $E))',229,201],
 ['eh-duplicate-export','(module (tag $E (export "f")) (func $f (export "f")))',107],
 ['eh-throw-ref-data','(module (func $f (throw_ref (ref.null any))))',110],
 ['eh-exn-is-not-any','(module (func $f (result anyref) (ref.null exn)))',110],
 ['eh-none-is-not-exn','(module (func $f (result exnref) (ref.null none)))',110],
 ['eh-pure-throw','(module (tag $E) (func $f (@effect pure) (throw $E)))',123],
 ['eh-owned-path','(module (@use "walz:core" (type $box)) (tag $E) (func $f (@let $x (@box.new i32 42) (block (throw $E) (@box.close (@move $x))))))',227],
];

exceptionInvalid.push(
 ['eh-caught-pure','(module (tag $E) (func $f (@effect pure) (block $done (try_table (catch $E $done) (throw $E)))))',123],
 ['eh-transitive-throw','(module (tag $E) (func $raise (throw $E)) (func $f (@effect reads writes allocates) (call $raise)))',123],
 ['eh-imported-tag','(module (import "h" "e" (tag $E)))',228],
 ['eh-inline-imported-tag','(module (tag $E (import "h" "e")))',229],
 ['eh-dead-unknown-tag','(module (func $f (block (unreachable) (throw $missing))))',230],
 ['eh-dead-catch-type',module('(block $h (block (unreachable) (try_table (catch $E $h))))'),110],
 ['eh-owned-indirect-throw','(module (@use "walz:core" (type $box)) (func $raise (throw_ref (ref.null exn))) (func $f (@let $x (@box.new i32 42) (block (call $raise) (@box.close (@move $x))))))',227],
);

exceptionPrograms.push(
 ['eh-anonymous-tag','(module (tag (param i32)) (func $f (export "f") (result i32) (try_table (result i32) (catch 0 0) (throw 0 (i32.const 42)))))',42],
 ['eh-exn-ref-is-null','(module (func $f (export "f") (result i32) (ref.is_null (ref.null exn))))',1],
 ['eh-let-exn-reference','(module (tag $E) (func $f (export "f") (result i32) (block (result i32) (block $done (try_table (catch $E $done) (@let $e (type (ref exn)) (block $caught (result (ref exn)) (try_table (result (ref exn)) (catch_all_ref $caught) (throw $E))) (throw_ref $e)))) 42)))',42],
);
exceptionInvalid.push(
 ['eh-is-null-numeric','(module (func $f (result i32) (ref.is_null (i32.const 0))))',110],
 ['eh-as-non-null-numeric','(module (func $f (result i32) (ref.as_non_null (i32.const 0))))',110],
);

exceptionPrograms.push(
 ['eh-polymorphic-exn-reference','(module (func $f (export "f") (result i32) (block (result i32) (drop (block (result (ref exn)) (ref.as_non_null (unreachable)))) (i32.const 42))))','trap'],
);
