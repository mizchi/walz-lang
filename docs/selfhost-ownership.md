# Bootstrap ownership checking

The compiler written in Walz now supports a bounded owned-box subset. It
checks a structured ownership contract before erasing moves into Core Wasm GC
operations. The ordinary independent type/stack/effect validator still runs
afterward. The supported subset includes structured tail loops and [native exceptional
control](selfhost-ownership-control.md), but not full Rust parity.

```walz
(module
  (@use "walz:core" (type $box))
  (func $take (param $value $box<i32>) (result i32)
    (@match (@move $value)
      (@case own ($number) $number)))
  (func $main (export "main") (result i32)
    (@let $value (@box.new i32 42)
      (call $take (@move $value)))))
```

## Supported source contract

- `$box<T>` has a shared, non-unit payload supported by the bootstrap type system.
  This includes i32, i64 and shared GC references. The box is owned even though
  its immutable payload is shared.
- `@box.new`, explicit `@move`, `@box.close`, and inferred `@match` with a single
  `@case own` arm are supported. A move names a binding.
- Lexical lets, named parameters, direct calls, returns, generic specialization,
  aliases and selected static-library imports retain ownership. A shared value
  shadowing an owned name does not consume the outer binding.
- Owners must be consumed exactly once on each normal path. Returning from a
  function requires all remaining local owners to have been consumed or moved
  into the result. Normal branches must agree on the owners still available.
- Implicit reads/copies, assignment to owned locals, discarded owned values,
  shared GC storage, and widening to shared reference types are rejected.
  `shared` constraints exclude boxes, including through aliases.
- An empty `(result)` means unit; multiple loop results are rejected rather
  than truncated.
- `@loop` binds fresh owner slots. `@recur` arguments use the corresponding
  binding types, evaluate in source order and update loop bindings simultaneously.
  Each backedge must consume the old loop owners and preserve exactly the outer
  available-owner set. A normal loop exit must consume all loop owners.
- Nested loops keep independent owner contexts and lexical recur signatures.
  Initializers run in source order in the outer value scope; loop bindings are
  visible only in the body. Recur in an initializer is rejected.
- `@for` and `@for-each` expand into the same structured loop before ownership
  checking. Conditions, bodies and steps all participate in the contract;
  a zero-iteration exit also has to consume every loop owner.
- Macros are checked after expansion. Expansion cannot hide a second move.

For example, this fails because the other branch still owns `$value`:

```walz
(module
  (@use "walz:core" (type $box))
  (func $main
    (@let $value (@box.new i32 42)
      (if (i32.const 1)
        (then (@box.close (@move $value)))
        (else (nop))))))
```

Closing a box lowers to dropping its GC reference; it does not invoke a host
resource destructor or force immediate garbage collection. Unpacking lowers
to an immutable GC field read. Construction lowers to GC allocation.

## Carrying an owner through a loop

```walz
(module
  (@use "walz:core" (type $box))
  (func $main (export "main") (result i32)
    (@loop $next
      (bind $value $box<i32> (@box.new i32 42))
      (bind $remaining i32 3)
      (result i32)
      (if (result i32) (i32.eqz $remaining)
        (then (@match (@move $value) (@case own ($number) $number)))
        (else (@recur $next (@move $value) (- $remaining 1)))))))
```

A loop can also return a box, replace a consumed box with a fresh box, or swap
two boxes through recur operands. A temporary owner introduced inside the body
must be consumed before recur. Consuming an outer owner only on the final exit
is allowed; consuming it on a backedge changes the outer context and is rejected.

Before this integration, the source ownership pass traversed `@for` as if it
were an ordinary expression, while final lowering added repetition afterward.
That could accept closing an outer owner in the condition or body on every
iteration. [`loop-syntax.walz`](../walz/frontend/loop-syntax.walz) now provides a
shared syntax expansion for elaboration and final lowering. The contract sees
the actual backedge and rejects those cases even when the condition is constant.

## Independent contract kernel

[`walz/checker/ownership.walz`](../walz/checker/ownership.walz) implements the
existing v1 Rust/Lean contract: nop, take, scope, seq, branch, loop, again and
stop. It receives an immutable postorder arena and entry owner IDs, checks
transitions, and constructs an opaque certificate only on success.
[`walz/frontend/ownership.walz`](../walz/frontend/ownership.walz) produces this
arena from monomorphic typed source and erases source markers after checking.
Malformed records supplied to the kernel are not certificates.

The kernel normalizes contexts as sorted sets. A take requires an available
slot. A scope binds a fresh slot and requires it to be consumed at normal exit.
A branch compares only normally completing arms. Loop contracts compare the
backedge context with the saved outer context; they do not execute loops or
prove termination. Stop requires an empty context.

Bounds are 4,096 owner slots, 262,144 arena nodes, nesting depth 128 and
1,048,576 operation evaluations. Children must precede parents, and malformed
shapes/ranges/indices are rejected. A shared arena cannot evade the evaluation
budget by referring repeatedly to earlier nodes. Source errors retain original
file/UTF-8 ranges and use diagnostic 227; the contract evaluation budget uses
150. Kernel records additionally identify the failed node and reason.

The port is compared with the unchanged executable
[`Ownership.lean`](../proof/Ownership.lean) on 352 deterministic contracts,
including nested scopes, branches, loop backedges and abrupt completion.
Separate negative controls cover cycles, duplicate IDs, malformed ranges,
depth and repeated-DAG exhaustion. The existing Lean soundness theorem is about
its contract model. These tests do not prove that the Walz implementation or
source extractor refines that model. Extraction, correspondence with types,
and marker erasure remain trusted compiler code.

## Deliberately closed boundaries

The ordinary v1 pass still rejects native WAT loops, labeled blocks/jumps
and select in functions involving owners. Structured recur targets
only the innermost loop and must occur in tail position, with exactly one operand
per binding. Arity/target/tail errors use diagnostic 205. These rules also apply
to shared loop arguments; ownership cannot be widened away through a shared
argument or loop result. [Core imports](selfhost-imports.md) remain closed;
native exceptions use the [v2 graph pass](selfhost-ownership-control.md) for
exception edges and named control transfers. The native control forms listed
above remain closed in the ordinary v1 pass. The remaining control forms still
require further extraction work. Resource own/borrow uses the separate
[policy-aware Core compiler](selfhost-resource-codegen.md), rather than the box pass.

Unit boxes, owned Option/Result/tuple/closure carriers, Future/Stream/tasks and
cancellation remain unsupported by this box-ownership entry. Core exports with
owned signatures are rejected until checked ABI adapters are available. Type
queries involving an owned type or owned binding are also rejected; their
isolated probes do not yet model an ownership context. Ordinary untyped macro
expansion can use the supported box forms.

The independent raw Wasm/GC IR API validates physical types and instructions;
it does not infer source ownership from a raw GC representation. The bootstrap
compiler does not invoke Lean or implement Rust's complete verified CLI.
See [parity work](selfhost-parity.md) and the separate
[WIT borrow lifetime checks](wit-borrows.md) in the main Rust/native backend.

## Reproduce

```sh
just test-selfhost-ownership
just test-selfhost-stage
just test-selfhost-e2e
```

The first gate requires the pinned Lean 4.34.1 toolchain. It runs the contract
kernel through Core+JSPI and Component adapters, checks transport counters after
success and rejection, and compares shared source cases with Rust. The
maintained v12 frontend corpus also exercises boxes through check/compile,
Chromium, and the two self-compiled stages, preserving binary output and
original diagnostics. The source fixtures are in
[`runtime/selfhost-front/ownership.mjs`](../runtime/selfhost-front/ownership.mjs)
and [`ownership-loops.mjs`](../runtime/selfhost-front/ownership-loops.mjs).
