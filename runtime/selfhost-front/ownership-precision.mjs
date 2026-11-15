// v16: numeric control frames and typed non-null rethrow; v15 captures are retained.
const core='(@use "walz:core" (type $box))';
const module=(body,extra='',locals='')=>`(module ${core} (tag $E) ${extra} (func $f (export "f") (result i32) ${locals} ${body}))`;
const open='(@match (@move $x) (@case own ($n) $n))';
const own=body=>`(@let $x (@box.new i32 42) ${body})`;
const caught=expr=>`(block $done (try_table (catch_all $done) ${expr}))`;
const exn='(block $exn (result (ref exn)) (try_table (result (ref exn)) (catch_all_ref $exn) (throw $E)))';
export const ownershipPrecisionPrograms=[
 ['numeric-catch',module(own(`(block (result i32) (block (try_table (catch 0 0) (throw 0))) ${open})`)),42],
 ['numeric-owned-branch',module(own('(@let $y (type $box<i32>) (block (result $box<i32>) (br 0 (@move $x))) (@match (@move $y) (@case own ($n) $n)))')),42],
 ...[0,1].map(flag=>['numeric-owned-br-if-'+flag,module(own(`(@let $y (type $box<i32>) (block (result $box<i32>) (br_if 0 (@move $x) ${flag})) (@match (@move $y) (@case own ($n) $n)))`)),42]),
 ['numeric-function-branch',module(own('(block (result i32) (@box.close (@move $x)) (br 1 42))')),42],
 ['numeric-function-catch',module(own('(block (result i32) (@box.close (@move $x)) (try_table (result i32) (catch $N 1) (throw $N 42)))'),'(tag $N (param i32))'),42],
 ['numeric-native-loop',module(own(`(block (result i32) (local.set $n 3) (block (loop (br_if 1 (i32.eqz $n)) (local.set $n (- $n 1)) (br 0))) ${open})`),'','(local $n i32)'),42],
 ['numeric-loop-body-ancestor',module(own(`(block (result i32) (block $outer (@loop $again (bind $i i32 0) (try_table (catch $E 2) (throw $E)))) ${open})`)),42],
 ['numeric-loop-initializer-ancestor',module(own(`(block (result i32) (block $outer (@loop $again (bind $i i32 (block (result i32) (try_table (result i32) (catch $E 2) (throw $E)))) (nop))) ${open})`)),42],
 ['numeric-if-condition-outer',module(own('(block (result i32) (@box.close (@move $x)) (if (result i32) (br 0 42) (then 1) (else 2)))')),42],
 ['nonnull-direct-rethrow',module(own(`(block (result i32) ${caught(`(throw_ref ${exn})`)} ${open})`)),42],
 ['nonnull-let-rethrow',module(own(`(block (result i32) ${caught(`(@let $e (type (ref exn)) ${exn} (throw_ref $e))`)} ${open})`)),42],
 ['nonnull-call-rethrow',module(own(`(block (result i32) ${caught('(throw_ref (call $get))')} ${open})`),`(func $get (result (ref exn)) ${exn})`),42],
 ['nonnull-parameter-rethrow',module(own(`(block (result i32) ${caught(`(call $raise ${exn})`)} ${open})`),'(func $raise (param $e (ref exn)) (throw_ref (local.get 0)))'),42],
 ['nonnull-ref-guard',module(own(`(block (result i32) ${caught(`(throw_ref (ref.as_non_null ${exn}))`)} ${open})`)),42],
 ['nullable-guard-after-close',module(own(`(block (result i32) (@box.close (@move $x)) ${caught('(throw_ref (ref.as_non_null (ref.null exn)))')} 42)`)),'trap'],
];
export const ownershipPrecisionInvalid=[
 ['numeric-function-abandons-owner',module(own('(block (br 1 42))')),227],
 ['numeric-catch-abandons-owner',module(own('(block (result i32) (try_table (result i32) (catch $N 1) (throw $N 42)))'),'(tag $N (param i32))'),227],
 ['numeric-branch-widening',module(own('(block (result i32) (drop (block (result anyref) (br 0 (@move $x)))) 42)')),227],
 ['numeric-loop-backedge-loses-owner',module(own('(block (result i32) (loop (@box.close (@move $x)) (br 0)) 42)')),227],
 ['numeric-loop-synthetic-inner',module(own('(block (result i32) (@loop $again (bind $i i32 0) (try_table (catch $E 0) (throw $E))) (@box.close (@move $x)) 42)')),229],
 ['numeric-loop-synthetic-outer',module(own('(block (result i32) (@loop $again (bind $i i32 0) (try_table (catch $E 1) (throw $E))) (@box.close (@move $x)) 42)')),229],
 ['numeric-loop-synthetic-initializer',module(own('(block (result i32) (@loop $again (bind $i i32 (try_table (result i32) (catch $N 0) (throw $N 0))) (nop)) (@box.close (@move $x)) 42)'),'(tag $N (param i32))'),229],
 ['numeric-target-out-of-range',module(own('(block (result i32) (br 99 42))')),112],
 ['nonnull-unknown-tag-escapes',module(own(`(block (result i32) (block $done (try_table (catch $E $done) (throw_ref ${exn}))) ${open})`)),227],
 ['nullable-shadow-rethrow',module(own(`(block (result i32) ${caught(`(@let $e (type (ref exn)) ${exn} (@let $e (type (ref null exn)) (ref.null exn) (throw_ref $e)))`)} ${open})`)),227],
 ['nullable-guard-live-owner',module(own(`(block (result i32) ${caught('(throw_ref (ref.as_non_null (ref.null exn)))')} ${open})`)),227],
 ['nullable-guard-callee-trap',module(own(`(block (result i32) ${caught('(call $guard)')} ${open})`),`(func $guard ${caught('(throw_ref (ref.as_non_null (ref.null exn)))')})`),227],
 ['unreachable-callee-trap',module(own(`(block (result i32) ${caught('(throw_ref (call $get))')} ${open})`),'(func $get (result (ref exn)) (unreachable))'),227],
 ['nullable-parameter-trap',module(own(`(block (result i32) ${caught('(call $raise (ref.null exn))')} ${open})`),'(func $raise (param $e (ref null exn)) (throw_ref $e))'),227],
];
ownershipPrecisionPrograms.push(
 ['nonnull-named-parameter',module(own(`(block (result i32) ${caught(`(call $raise ${exn})`)} ${open})`),'(func $raise (param $e (ref exn)) (throw_ref $e))'),42],
 ['nonnull-loop-binding',module(own(`(block (result i32) ${caught(`(@loop $again (bind $e (ref exn) ${exn}) (throw_ref $e))`)} ${open})`)),42],
 ['numeric-loop-owned-scope',module(own(`(block (result i32) (block $outer (@loop $again (bind $y $box<i32> (@box.new i32 1)) (try_table (catch $E 2) (block (@box.close (@move $y)) (throw $E))))) ${open})`)),42],
 ['recur-native-name-shadow',module(own(`(block (result i32) (@loop $again (bind $i i32 1) (block $again (if $i (then (@recur $again 0)) (else (nop))))) ${open})`)),42],
);
ownershipPrecisionInvalid.push(
 ['numeric-loop-owned-scope-abandoned',ownershipPrecisionPrograms.find(x=>x[0]==='numeric-loop-owned-scope')[1].replace('(@box.close (@move $y))','(nop)'),227],
 ['numeric-loop-pending-initializer',module(own(`(block (result i32) (block $outer (@loop $again (bind $y $box<i32> (@box.new i32 1)) (bind $i i32 (block (result i32) (try_table (result i32) (catch $E 2) (throw $E)))) (@box.close (@move $y)))) ${open})`)),227],
 ['nullable-guard-pending-argument',module(`(block (result i32) ${caught('(call $consume (@box.new i32 1) (ref.as_non_null (ref.null exn)))')} 42)`,'(func $consume (param $x $box<i32>) (param $e (ref exn)) (@box.close (@move $x)))'),227],
 ['cast-opaque-before-ownership',module(own(`(block (result i32) ${caught('(drop (ref.cast (ref $Thing) (ref.null any)))')} ${open})`),'(type $Thing (struct))'),202],
 ['cast-callee-opaque-before-ownership',module(own(`(block (result i32) ${caught('(call $middle)')} ${open})`),`(type $Thing (struct)) (func $middle (call $guard)) (func $guard ${caught('(drop (ref.cast (ref $Thing) (ref.null any)))')})`),202],
 ['nonnull-declaration-typecheck',module(own(`(block (result i32) ${caught('(throw_ref (call $get))')} ${open})`),'(func $get (result (ref exn)) (ref.null exn))'),110],
 ['numeric-negative-depth',module(own('(block (result i32) (br -1 42))')),112],
);
