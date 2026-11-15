import {ownershipLoopPrograms,ownershipLoopInvalid} from "./ownership-loops.mjs";
// Source cases are also used by the fixed-point stage gate.
const core='(@use "walz:core" (type $box))';
const module=(body,extra='')=>`(module ${core} ${extra} (func $entry (export "f") (result i32) (@effect reads writes allocates) ${body}))`;
export const ownershipPrograms=[
  ...ownershipLoopPrograms,
  ['box-close',module('(@let $x (@box.new i32 42) (block (result i32) (@box.close (@move $x)) 42))'),42],
  ['box-open',module('(@let $x (@box.new i32 42) (@match (@move $x) (@case own ($n) $n)))'),42],
  ['box-branches',module('(@let $x (@box.new i32 42) (block (result i32) (if 1 (then (@box.close (@move $x))) (else (@box.close (@move $x)))) 42))'),42],
  ['box-call',module('(@let $x (@box.new i32 42) (call $take (@move $x)))','(func $take (param $x $box<i32>) (result i32) (@match (@move $x) (@case own ($n) $n)))'),42],
  ['box-return',module('(@let $x (call $make) (@match (@move $x) (@case own ($n) $n)))','(func $make (result $box<i32>) (@box.new i32 42))'),42],
  ['box-shadow',module('(@let $x (@box.new i32 42) (block (result i32) (@let $x (@box.new i64 1) (@box.close (@move $x))) (@match (@move $x) (@case own ($n) $n))))'),42],
  ['box-generic',module('(@let $x (call $make<i32> 42) (@match (@move $x) (@case own ($n) $n)))','(func $make (@type.params $T) (@where (shared $T) (nonunit $T)) (param $x $T) (result $box<$T>) (@box.new $T $x))'),42],
  ['box-return-early' ,module('(@let $x (@box.new i32 42) (block (result i32) (@box.close (@move $x)) (return 42)))'),42],
];
export const ownershipInvalid=[
  ...ownershipLoopInvalid,
  ['box-unconsumed',module('(@let $x (@box.new i32 42) 42)'),227],
  ['box-double-move',module('(@let $x (@box.new i32 42) (block (result i32) (@box.close (@move $x)) (@box.close (@move $x)) 42))'),227],
  ['box-implicit-copy',module('(@let $x (@box.new i32 42) (block (result i32) (@box.close $x) 42))'),227],
  ['box-unequal-branches',module('(@let $x (@box.new i32 42) (block (result i32) (if 1 (then (@box.close (@move $x))) (else (nop))) 42))'),227],
  ['box-return-leak',module('(@let $x (@box.new i32 42) (return 42))'),227],
  ['box-to-anyref',module('(call $ignore (@box.new i32 42))','(func $ignore (param $x anyref) (result i32) 42)'),227],
  ['box-drop',module('(block (result i32) (drop (@box.new i32 42)) 42)'),227],
  ['box-shared-constraint',module('(call $share<$box<i32>> (@box.new i32 42))','(func $share (@type.params $T) (@where (shared $T)) (param $x $T) (result i32) 42)'),207],
  ['box-gc-field',module('42','(type $Bad (struct (field $owner $box<i32>))) (func $keep (param $x (ref $Bad)) (result i32) 42)'),227],
  ['box-public-owned-result','(module '+core+' (func $make (export "f") (result $box<i32>) (@box.new i32 42)))',227],
  ['box-select',module('(@let (($x (@box.new i32 1)) ($y (@box.new i32 42))) (@let $out (type $box<i32>) (select (@move $x) (@move $y) 0) (@match (@move $out) (@case own ($n) $n))))'),227],
  ['box-move-to-anyref',module('(@let $x (@box.new i32 42) (call $ignore (@move $x)))','(func $ignore (param $x anyref) (result i32) 42)'),227],
  ['box-unconsumed-parameter',module('(call $take (@box.new i32 42))','(func $take (param $x $box<i32>) (result i32) 42)'),227],
  ['box-macro-copy',module('(@let $x (@box.new i32 42) (block (result i32) (@$close $x) (@$close $x) 42))','(@macro $close (rule (?x:ident) (@box.close (@move ?x))))'),227],
  ['box-owned-query',module('(@let $x (@box.new i32 42) (block (result i32) (drop (@$width (@move $x))) (@box.close (@move $x)) 42))','(@macro $width (rule (?x:expr) (infer (?T ?x)) 32))'),227],
  ['box-wrong-pattern' ,module('(@let $x (@box.new i32 42) (@match (@move $x) (@case some ($n) $n)))'),208],
  ['move-shared',module('(@let $x (type i32) 42 (@move $x))'),227],
];

export const ownershipProjects=[['box-static-library',[
  ['main.walz','(module (@use "./lib.walz" (func $make) (func $take)) (func $entry (export "f") (result i32) (call $take (call $make))))'],
  ['lib.walz','(@lib (@use "walz:core" (type $box)) (@export (func $make) (func $take)) (func $make (result $box<i32>) (@box.new i32 42)) (func $take (param $x $box<i32>) (result i32) (@match (@move $x) (@case own ($n) $n))))'],
],42]];
