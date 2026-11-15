// v16: numeric catch graduated to ownership-precision; v15 captures stay frozen.
const core='(@use "walz:core" (type $box))';
const module=(body,extra='')=>`(module ${core} (tag $E) ${extra} (func $f (export "f") (result i32) ${body}))`;
const open='(@match (@move $x) (@case own ($n) $n))';
export const ownershipControlPrograms=[
 ['owned-caught-throw',module(`(@let $x (@box.new i32 42) (block (result i32) (block $done (try_table (catch $E $done) (throw $E))) ${open}))`),42],
 ['owned-close-before-throw',module('(@let $x (@box.new i32 1) (block (result i32) (block $done (try_table (catch $E $done) (block (@box.close (@move $x)) (throw $E)))) 42))'),42],
 ['owned-throwing-call',module(`(@let $x (@box.new i32 42) (block (result i32) (block $done (try_table (catch $E $done) (call $raise))) ${open}))`,'(func $raise (throw $E))'),42],
 ['owned-throwing-call-normal',module(`(@let $x (@box.new i32 42) (block (result i32) (block $done (try_table (catch $E $done) (call $raise 0))) ${open}))`,'(func $raise (param $flag i32) (if $flag (then (throw $E)) (else (nop))))'),42],
 ['owned-nested-scopes',module(`(@let $x (@box.new i32 42) (block (result i32) (block $done (try_table (catch $E $done) (@let $y (@box.new i32 1) (block (@box.close (@move $y)) (throw $E))))) ${open}))`),42],
 ['owned-callee-consumes-argument',module('(block (result i32) (block $done (try_table (catch $E $done) (call $consume (@box.new i32 1)))) 42)','(func $consume (param $x $box<i32>) (block (@box.close (@move $x)) (throw $E)))'),42],
 ['owned-branch-value',module(`(@let $x (@box.new i32 42) (@let $y (type $box<i32>) (block $done (result $box<i32>) (br $done (@move $x))) (@match (@move $y) (@case own ($n) $n))))`),42],
 ['owned-conditional-branch-value',module(`(@let $x (@box.new i32 42) (@let $y (type $box<i32>) (block $done (result $box<i32>) (br_if $done (@move $x) 0)) (@match (@move $y) (@case own ($n) $n))))`),42],
 ['owned-return',module('(@let $x (@box.new i32 1) (block (result i32) (@box.close (@move $x)) (return 42)))'),42],
 ['owned-loop-catch',module(`(@let $x (@box.new i32 42) (block (result i32) (@loop $next (bind $i i32 3) (block (block $done (try_table (catch $E $done) (call $raise))) (if $i (then (@recur $next (- $i 1))) (else (nop))))) ${open}))`,'(func $raise (throw $E))'),42],
 ['owned-nested-tag-identity',module(`(@let $x (@box.new i32 42) (block (result i32) (block $b (try_table (catch $B $b) (block $a (try_table (catch $E $a) (throw $B))))) ${open}))`,'(tag $B)'),42],
 ['owned-local-handler-does-not-escape',module(`(@let $x (@box.new i32 42) (block (result i32) (call $handled) ${open}))`,'(func $handled (block $done (try_table (catch $E $done) (throw $E))))'),42],
 ['owned-fresh-temporary',module('(call $consume (@box.new i32 42) 0)','(func $consume (param $x $box<i32>) (param $n i32) (result i32) (@match (@move $x) (@case own ($v) $v)))'),42],
];
export const ownershipControlInvalid=[
 ['owned-unhandled-throw',module('(@let $x (@box.new i32 42) (throw $E))'),227],
 ['owned-scoped-catch-leak',module('(block (result i32) (block $done (try_table (catch $E $done) (@let $x (@box.new i32 42) (throw $E)))) 42)'),227],
 ['owned-pending-fresh-argument',module('(block (result i32) (block $done (try_table (catch $E $done) (drop (call $consume (@box.new i32 42) (throw $E))))) 42)','(func $consume (param $x $box<i32>) (param $n i32) (result i32) (@match (@move $x) (@case own ($v) $v)))'),227],
 ['owned-pending-moved-argument',module('(@let $x (@box.new i32 42) (block (result i32) (block $done (try_table (catch $E $done) (drop (call $consume (@move $x) (call $raise))))) 42))','(func $consume (param $x $box<i32>) (param $n i32) (result i32) (@match (@move $x) (@case own ($v) $v))) (func $raise (result i32) (throw $E))'),227],
 ['owned-pending-returned-argument',module('(block (result i32) (block $done (try_table (catch $E $done) (drop (call $consume (call $make) (throw $E))))) 42)','(func $make (result $box<i32>) (@box.new i32 42)) (func $consume (param $x $box<i32>) (param $n i32) (result i32) (@match (@move $x) (@case own ($v) $v)))'),227],
 ['owned-branch-abandons-scope',module('(block (result i32) (block $done (@let $x (@box.new i32 42) (br $done))) 42)'),227],
 ['owned-normal-exception-join',module(`(@let $x (@box.new i32 42) (block (result i32) (block $done (try_table (catch $E $done) (block (call $maybe 1) (@box.close (@move $x))))) ${open}))`,'(func $maybe (param $flag i32) (if $flag (then (throw $E)) (else (nop))))'),227],
 ['owned-callee-abandons-argument',module('(block (result i32) (block $done (try_table (catch $E $done) (call $consume (@box.new i32 42)))) 42)','(func $consume (param $x $box<i32>) (throw $E))'),227],
 ['owned-throw-payload',module('42','(tag $Bad (param $box<i32>))'),227],
 ['owned-host-boundary',module('(@let $x (@box.new i32 1) (block (result i32) (call $host) (@box.close (@move $x)) 42))','(import "h" "f" (func $host))'),228],
 ['owned-null-throw-ref',module('(@let $x (@box.new i32 42) (block (result i32) (block $done (try_table (catch_all $done) (throw_ref (ref.null exn)))) (@box.close (@move $x)) 42))'),227],
];

ownershipControlInvalid.push(
 ['owned-branch-widening',module('(@let $x (@box.new i32 42) (block (result i32) (drop (block $done (result anyref) (br $done (@move $x)))) 42))'),227],
 ['owned-bare-drop',module('(@let $x (@box.new i32 42) (block (result i32) (drop $x) 42))'),227],
 ['owned-labelled-export','(module '+core+' (tag $E) (func $make (result $box<i32>) (@box.new i32 42)) (export "f" (func $make)))',227],
);
ownershipControlPrograms.push(
 ['owned-conditional-branch-taken',ownershipControlPrograms.find(x=>x[0]==='owned-conditional-branch-value')[1].replace('(@move $x) 0)','(@move $x) 1)'),42],
 ['owned-expression-inside-arithmetic',module('(+ (@let $x (@box.new i32 40) (@match (@move $x) (@case own ($n) $n))) 2)'),42],
);

ownershipControlInvalid.push(['owned-external-without-exceptions',ownershipControlInvalid.find(x=>x[0]==='owned-labelled-export')[1].replace('(tag $E)',''),227]);
const nativeLoop='(module '+core+' (tag $E) (func $f (export "f") (result i32) (local $n i32) (@let $x (@box.new i32 42) (block (result i32) (local.set $n 3) (block $done (loop $again (br_if $done (i32.eqz $n)) (local.set $n (- $n 1)) (br $again))) '+open+'))))';
ownershipControlPrograms.push(['owned-native-loop',nativeLoop,42]);
ownershipControlInvalid.push(['owned-native-loop-loses-owner',nativeLoop.replace('(br $again)','(block (@box.close (@move $x)) (br $again))'),227]);
