// Maintained ownership/control corpus v12; earlier stage captures are immutable.
const core='(@use "walz:core" (type $box) (type $list))';
const module=body=>`(module ${core} (func $entry (export "f") (result i32) ${body}))`;
const value='(@match (@move $x) (@case own ($n) $n))';
export const ownershipLoopPrograms=[
  ['box-loop-carry',module(`(@loop $next (bind $x $box<i32> (@box.new i32 42)) (bind $n i32 3) (result i32)
    (if (result i32) (i32.eqz $n) (then ${value}) (else (@recur $next (@move $x) (- $n 1)))))`),42],
  ['box-loop-replace',module(`(@loop $next (bind $x $box<i32> (@box.new i32 42)) (bind $n i32 3) (result i32)
    (if (result i32) (i32.eqz $n) (then ${value})
      (else (@let $number (type i32) ${value} (@recur $next (@box.new i32 $number) (- $n 1))))))`),42],
  ['box-loop-simultaneous-swap',module(`(@loop $next
    (bind $x $box<i32> (@box.new i32 20)) (bind $y $box<i32> (@box.new i32 22)) (bind $n i32 3) (result i32)
    (if (result i32) (i32.eqz $n)
      (then (@let $a (type i32) ${value} (@match (@move $y) (@case own ($b) (+ $a $b)))))
      (else (@recur $next (@move $y) (@move $x) (- $n 1)))))`),42],
  ['box-loop-owner-result',module(`(@let $out (type $box<i32>)
    (@loop $next (bind $x $box<i32> (@box.new i32 42)) (bind $n i32 2) (result $box<i32>)
      (if (result $box<i32>) (i32.eqz $n) (then (@move $x)) (else (@recur $next (@move $x) (- $n 1)))))
    (@match (@move $out) (@case own ($number) $number)))`),42],
  ['box-loop-nested',module(`(@loop $outer (bind $x $box<i32> (@box.new i32 42)) (bind $n i32 2) (result i32)
    (block (result i32)
      (@loop $inner (bind $y $box<i64> (@box.new i64 1)) (bind $m i64 2)
        (if (i64.eqz $m) (then (@box.close (@move $y))) (else (@recur $inner (@move $y) (- $m 1)))))
      (if (result i32) (i32.eqz $n) (then ${value}) (else (@recur $outer (@move $x) (- $n 1))))))`),42],
  ['box-loop-init-move',module(`(@let $x (@box.new i32 42)
    (@loop $next (bind $x $box<i32> (@move $x)) (result i32) ${value}))`),42],
  ['box-loop-parallel-initializers',module('(@let $x (@box.new i32 42) (@loop $l (bind $x i32 1) (bind $y $box<i32> (@move $x)) (result i32) (@match (@move $y) (@case own ($number) $number))))'),42],
  ['box-loop-consumes-outer-at-exit' ,module(`(@let $x (@box.new i32 42)
    (@loop $next (bind $n i32 3) (result i32)
      (if (result i32) (i32.eqz $n) (then ${value}) (else (@recur $next (- $n 1))))))`),42],
  ['box-loop-return-cleans',module('(@loop $l (bind $x $box<i32> (@box.new i32 42)) (result i32) (block (result i32) (@box.close (@move $x)) (return 42)))'),42],
  ['box-loop-shared-shadow' ,module(`(@let $x (@box.new i32 42)
    (block (result i32) (@loop $next (bind $x i32 3) (if (i32.eqz $x) (then (nop)) (else (@recur $next (- $x 1))))) ${value}))`),42],
  ['box-for-keeps-outer-owner',module(`(@let $x (@box.new i32 42)
    (block (result i32) (@for $next (bind $i i64 0) (while (< $i 3)) (step (+ $i 1)) (nop)) ${value}))`),42],
  ['box-for-temporary',module('(block (result i32) (@for $next (bind $i i32 0) (while (< $i 3)) (step (+ $i 1)) (@let $x (@box.new i32 $i) (@box.close (@move $x)))) 42)'),42],
  ['box-for-each-temporary',module('(block (result i32) (@for-each $i (@list.new i32 1 2 3) (@let $x (@box.new i32 $i) (@box.close (@move $x)))) 42)'),42],
  ['box-loop-empty-result',module('(block (result i32) (@loop $l (bind $x $box<i32> (@box.new i32 42)) (result) (@box.close (@move $x))) 42)'),42],
  ['box-loop-after-owner' ,module('(@let $x (@box.new i32 42) (block (result i32) (@box.close (@move $x)) (@loop $l (nop)) 42))'),42],
];
export const ownershipLoopInvalid=[
  ['box-loop-leak',module('(@loop $l (bind $x $box<i32> (@box.new i32 42)) (result i32) 42)'),227],
  ['box-loop-drop-on-recur',module('(@loop $l (bind $x $box<i32> (@box.new i32 42)) (bind $n i32 2) (result i32) (@recur $l (@box.new i32 42) (- $n 1)))'),227],
  ['box-loop-takes-outer',module('(@let $x (@box.new i32 42) (@loop $l (bind $n i32 2) (result i32) (block (result i32) (@box.close (@move $x)) (@recur $l (- $n 1)))))'),227],
  ['box-loop-double-argument',module('(@loop $l (bind $x $box<i32> (@box.new i32 20)) (bind $y $box<i32> (@box.new i32 22)) (result i32) (@recur $l (@move $x) (@move $x)))'),227],
  ['box-loop-local-leak-on-recur',module('(@loop $l (bind $x $box<i32> (@box.new i32 42)) (result i32) (@let $y (@box.new i32 1) (@recur $l (@move $x))))'),227,'(@recur $l (@move $x))'],
  ['box-loop-init-double-move',module('(@let $x (@box.new i32 42) (@loop $l (bind $a $box<i32> (@move $x)) (bind $b $box<i32> (@move $x)) (result i32) (block (result i32) (@box.close (@move $a)) (@box.close (@move $b)) 42)))'),227],
  ['box-loop-exit-join' ,module('(@loop $l (bind $x $box<i32> (@box.new i32 42)) (result i32) (if (result i32) 1 (then (block (result i32) (@box.close (@move $x)) 42)) (else 42)))'),227],
  ['box-for-takes-outer',module('(@let $x (@box.new i32 42) (block (result i32) (@for $l (bind $i i32 0) (while (< $i 3)) (step (+ $i 1)) (@box.close (@move $x))) 42))'),227],
  ['box-for-condition-takes-outer',module('(@let $x (@box.new i32 42) (block (result i32) (@for $l (bind $i i32 0) (while (block (result i32) (@box.close (@move $x)) 0)) (step (+ $i 1)) (nop)) 42))'),227],
  ['box-for-each-takes-outer',module('(@let $x (@box.new i32 42) (block (result i32) (@for-each $i (@list.new i32 1 2) (@box.close (@move $x))) 42))'),227],
  ['box-for-owned-binding' ,module('(@for $l (bind $x $box<i32> (@box.new i32 42)) (while 0) (step (@move $x)) (@box.close (@move $x)))'),227],
  ['box-loop-recur-widens',module('(@loop $l (bind $x anyref (ref.null any)) (result i32) (@recur $l (@box.new i32 42)))'),227],
  ['box-loop-result-widens','(module '+core+' (func $take (param $x anyref) (result i32) 42) (func $entry (export "f") (result i32) (call $take (@loop $l (result $box<i32>) (@box.new i32 42)))))',227],
  ['box-loop-multiple-results',module('(@loop $l (bind $x $box<i32> (@box.new i32 42)) (result i32 i64) (block (result i32) (@box.close (@move $x)) 42))'),104],
  ['box-loop-recur-arity' ,module('(@loop $l (bind $x $box<i32> (@box.new i32 42)) (result i32) (@recur $l))'),205],
  ['box-loop-non-tail',module('(@loop $l (bind $x $box<i32> (@box.new i32 42)) (result i32) (block (result i32) (@recur $l (@move $x)) 42))'),205],
  ['box-loop-outer-target',module('(@loop $outer (bind $x $box<i32> (@box.new i32 42)) (result i32) (@loop $inner (result i32) (@recur $outer (@move $x))))'),205],
  ['box-loop-init-recur',module('(@loop $outer (bind $x $box<i32> (@box.new i32 42)) (result i32) (@loop $inner (bind $n i32 (@recur $outer (@move $x))) (result i32) 42))'),205],
];
