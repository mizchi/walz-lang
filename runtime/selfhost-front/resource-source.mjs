// v22: explicit host protocols extend the separately captured source contracts.
const file='test:files/host#file', socket='test:files/host#socket';
export const resourceSourcePolicy=[
 {module:'files',name:'make',identity:file,operation:1,params:[],result:3,suspends:0},
 {module:'files',name:'read',identity:file,operation:2,params:[4],result:1,suspends:1},
 {module:'files',name:'close',identity:file,operation:3,params:[1],result:0,suspends:0},
 {module:'clock',name:'yield',identity:'',operation:0,params:[],result:0,suspends:1},
];
const prefix=`(module (type $File (@resource "${file}" $close))
(import "files" "make" (func $make (result (@resource $File))))
(import "files" "read" (func $read (param $f (@borrow $File)) (result i32)))
(import "files" "close" (func $close (param $id i32)))
(import "clock" "yield" (func $yield))`;
const module=(body,extra='')=>`${prefix} ${extra} (func $main (result i32) ${body}))`;
export const resourceSourcePrograms=[
 ['scoped',module('(@using $f (call $make) (call $read $f))')],
 ['reborrow-helper',module('(@using $f (call $make) (call $twice $f))','(func $twice (param $f (@borrow $File)) (result i32) (+ (call $read $f) (call $read $f)))')],
 ['owner-let-close',module('(@let $f (call $make) (block (result i32) (@resource.close (@move $f)) 42))')],
 ['owner-argument',module('(@let $f (call $make) (block (result i32) (call $dispose (@move $f)) 42))','(func $dispose (param $f (@resource $File)) (@resource.close (@move $f)))')],
 ['suspend-reuse',module('(@using $f (call $make) (block (result i32) (drop (call $read $f)) (call $yield) (call $read $f)))')],
 ['both-branches',module('(@using $f (call $make) (if (result i32) 1 (then (call $read $f)) (else 42)))')],
 ['separate-branch-owners',module('(if (result i32) 1 (then (@using $f (call $make) (call $read $f))) (else (@using $g (call $make) (call $read $g))))')],
 ['nested-using',module('(@using $f (call $make) (@using $g (call $make) (+ (call $read $f) (call $read $g))))')],
 ['typed-let',module('(@let $f (type (@resource $File)) (call $make) (@using $b (@move $f) (call $read $b)))')],
 ['type-alias',module('(@using $f (call $make) (call $get $f))','(@type.alias $B (@borrow $File)) (func $get (param $f $B) (result i32) (call $read $f))')],
 ['compact-borrow',module('(@using $f (call $make) (call $get $f))','(@use "walz:core" (type $borrow)) (func $get (param $f $borrow<$File>) (result i32) (call $read $f))')],
 ['explicit-effect',module('(@using $f (call $make) (call $read $f))').replace('(func $main (result i32)','(func $main (result i32) (@effect host reads writes allocates suspends)')],
];
export const resourceSourceInvalid=[
 ['leaked-owner',module('(@let $f (call $make) 42)'),227],
 ['double-move',module('(@let $f (call $make) (block (result i32) (@resource.close (@move $f)) (@resource.close (@move $f)) 42))'),227],
 ['borrow-close',module('(@using $f (call $make) (block (result i32) (@resource.close $f) 42))'),227],
 ['borrow-return',module('42','(func $escape (param $f (@borrow $File)) (result (@borrow $File)) $f)'),227],
 ['borrow-let',module('(@using $f (call $make) (@let $b $f (call $read $b)))'),227],
 ['borrow-storage',module('42','(type $Bad (struct (field (@borrow $File))))'),227],
 ['raw-destructor',module('(block (result i32) (call $close 1) 42)'),228],
 ['untrusted-import',module('42').replace('"make"','"unknown"'),228],
 ['forge-raw-handle',module('(@using $f (@resource.new $File 1) (call $read $f))'),230],
 ['wrong-argument-type',module('(@using $f (call $make) (call $read 1))'),110],
 ['wrong-result-type',module('(@using $f (call $make) (call $read $f))').replace('(func $main (result i32)','(func $main (result i64)'),110],
 ['unknown-local',module('(@using $f (call $make) (call $read $missing))'),112],
 ['effect-pure',module('(@using $f (call $make) (call $read $f))').replace('(func $main (result i32)','(func $main (result i32) (@effect pure)'),123],
 ['effect-missing-suspend',module('(@using $f (call $make) (call $read $f))').replace('(func $main (result i32)','(func $main (result i32) (@effect host)'),123],
 ['recursion',module('(@using $f (call $make) (call $again $f))','(func $again (param $f (@borrow $File)) (result i32) (call $again $f))'),230],
 ['loop-closed',module('(@using $f (call $make) (@loop $again (result i32) (@recur $again)))'),230],
 ['branch-leak',module('(@let $f (call $make) (if (result i32) 0 (then (block (result i32) (@resource.close (@move $f)) 42)) (else 42)))'),227],
 ['borrow-branch-escape',module('(@using $f (call $make) (br 0 $f))'),230],
 ['using-owned-result',module('(@using $f (call $make) (call $make))'),227],
];
resourceSourcePrograms.push(
 ['scalar-let',module('(@using $f (call $make) (@let $x (type i32) 42 (+ $x (call $read $f))))')],
);
resourceSourceInvalid.push(
 ['block-result-width',module('(block (result i64) 42)'),110],
 ['if-result-width',module('(if (result i64) 1 (then 42) (else 42))'),110],
 ['if-arm-head',module('(if (result i32) 1 (bogus 42) (else 42))'),104],
 ['nop-hidden-owner',module('(block (result i32) (nop (call $make)) 42)'),104],
 ['move-hidden-owner',module('(@let $f (call $make) (block (result i32) (@resource.close (@move $f (call $make))) 42))'),104],
 ['close-hidden-owner',module('(@let $f (call $make) (block (result i32) (@resource.close (@move $f) (call $make)) 42))'),104],
 ['local-get-hidden-owner',module('(@using $f (call $make) (call $read (local.get $f (call $make))))'),104],
 ['const-hidden-owner',module('(i32.const 42 (call $make))'),104],
 ['unread-module',module('42','(@use "./unread.walz" (func $hidden))'),230],
 ['unknown-core-selector',module('42','(@use "walz:core" (func $hidden))'),230],
 ['duplicate-function',module('42','(func $main (result i32) 0)'),206],
 ['duplicate-parameter',module('42','(func $f (param $x i32) (param $x i32) (result i32) $x)'),206],
 ['unused-alias-cycle',module('42','(@type.alias $A $B) (@type.alias $B $A)'),110],
 ['duplicate-resource-identity',module('42',`(type $Other (@resource "${file}" $close))`),206],
 ['import-hidden-body',module('42').replace('(func $make (result (@resource $File)))','(func $make (result (@resource $File)) (call $make))'),228],
);
resourceSourcePrograms.push(['unicode-comment',';; UTF-8の位置を保持する\n'+resourceSourcePrograms[0][1]]);
// v20 adds checked owned outputs; older v19 captures remain immutable.
resourceSourcePrograms.push(
 ['owned-factory-helper',module('(@using $f (call $new) (call $read $f))','(func $new (result (@resource $File)) (call $make))')],
 ['owned-identity',module('(@using $f (call $id (call $make)) (call $read $f))','(func $id (param $f (@resource $File)) (result (@resource $File)) (@move $f))')],
 ['owned-result-branches',module('(@using $f (call $new) (call $read $f))','(func $new (result (@resource $File)) (if (result (@resource $File)) 1 (then (call $make)) (else (call $make))))')],
 ['owned-result-block',module('(@using $f (call $new) (call $read $f))','(func $new (result (@resource $File)) (block (result (@resource $File)) (call $make)))')],
);
resourceSourceInvalid.push(
 ['owned-result-extra-leak',module('42','(func $new (result (@resource $File)) (@let $lost (call $make) (call $make)))'),227],
 ['owned-result-already-closed',module('42','(func $new (result (@resource $File)) (@let $f (call $make) (block (result (@resource $File)) (@resource.close (@move $f)) (@move $f))))'),227],
 ['owned-result-copy',module('42','(func $id (param $f (@resource $File)) (result (@resource $File)) $f)'),227],
);
export const resourceSourceProjects=[
 ['resource-library',[
  ['main.walz','(module (@use "./file.walz" (func $new) (func $read)) (func $main (result i32) (@using $f (call $new) (call $read $f))))'],
  ['file.walz',`(@lib (@export (opaque $File) (func $new) (func $read))
    (type $File (@resource "${file}" $drop))
    (import "files" "make" (func $make (result (@resource $File))))
    (import "files" "read" (func $get (param $f (@borrow $File)) (result i32)))
    (import "files" "close" (func $drop (param $id i32)))
    (import "untrusted" "unused" (func $unused))
    (func $new (result (@resource $File)) (call $make))
    (func $read (param $f (@borrow $File)) (result i32) (call $get $f)))`],
 ]],
];
resourceSourceProjects.push(['resource-reexport',[
 ['main.walz','(module (@use "./facade.walz" (type $Handle) (func $create) (func $get)) (func $main (result i32) (@let $f (type (@resource $Handle)) (call $create) (@using $b (@move $f) (call $get $b)))))'],
 ['facade.walz','(@lib (@use "./file.walz" (type $File $Handle) (func $new $create) (func $read $get)) (@export (type $Handle) (func $create) (func $get)))'],
 resourceSourceProjects[0][1][1],
]]);
export const resourceSourceProjectInvalid=[
 ['private-resource-helper',[
  ['main.walz','(module (@use "./file.walz" (func $make)) (func $main (result i32) (@using $f (call $make) 42)))'],resourceSourceProjects[0][1][1],
 ],201],
 ['library-owned-leak',[
  resourceSourceProjects[0][1][0],
  ['file.walz',resourceSourceProjects[0][1][1][1].replace('(call $get $f)','(@let $lost (call $make) (call $get $f))')],
 ],227],
 ['missing-resource-library',[resourceSourceProjects[0][1][0]],200],
];
resourceSourceProjects.push(
 ['library-compact-borrow',[
  resourceSourceProjects[0][1][0],
  ['file.walz',resourceSourceProjects[0][1][1][1].replace('(@lib','(@lib (@use "walz:core" (type $borrow))').replaceAll('(@borrow $File)','$borrow<$File>')],
 ]],
 ['library-lexical-shadow',[
  ['main.walz','(module (@use "./file.walz" (func $new) (func $read)) (func $main (result i32) (@let $make (type i32) 42 (@using $f (call $new) (+ $make (call $read $f))))))'],
  resourceSourceProjects[0][1][1],
 ]],
);
resourceSourceProjectInvalid.push(
 ['foreign-opaque-definition',resourceSourceProjects[1][1].map(([path,source])=>[path,path==='facade.walz'?source.replace('(type $Handle) (func $create) (func $get)))','(opaque $Handle) (func $create) (func $get)))'):source]),201],
 ['resource-module-cycle',[
  ['main.walz','(module (@use "./a.walz" (func $f)) (func $main (call $f)))'],
  ['a.walz','(@lib (@use "./b.walz" (func $g)) (@export (func $f)) (func $f (call $g)))'],
  ['b.walz','(@lib (@use "./a.walz" (func $f)) (@export (func $g)) (func $g (call $f)))'],
 ],203],
 ['library-unknown-local',[
  resourceSourceProjects[0][1][0],
  ['file.walz',';; 日本語の位置\n'+resourceSourceProjects[0][1][1][1].replace('(call $get $f)','(call $get $missing)')],
 ],112],
 ['library-duplicate-path',[
  ...resourceSourceProjects[0][1],resourceSourceProjects[0][1][1],
 ],201],
 ['library-initialization',[
  resourceSourceProjects[0][1][0],
  ['file.walz',resourceSourceProjects[0][1][1][1].replace('(@lib','(@lib (global $g i32 (i32.const 0))')],
 ],223],
);
