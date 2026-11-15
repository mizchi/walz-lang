# Bootstrap exceptional ownership

Modules that combine owned boxes with native exceptions now use a v2 ownership
graph before marker erasure. Other box programs retain the structured v1 pass.
The new graph connects normal completion, named/numeric branches, catches, calls and
structured recur backedges. It uses the existing Rust/Lean availability contract.

```walz
(module
  (@use "walz:core" (type $box))
  (tag $Failure)
  (func $raise (throw $Failure))
  (func $main (export "main") (result i32)
    (@let $value (@box.new i32 42)
      (block (result i32)
        (block $caught
          (try_table
            (catch $Failure $caught)
            (call $raise)))
        (@match (@move $value)
          (@case own ($number) $number))))))
```

The owner remains available on the normal and caught paths, and the match
consumes it. The program returns 42. The bounded GC effect vocabulary still
rejects a `pure` annotation on a function containing a throw, even a locally
caught throw. The ownership summary does not relax that separate check.

## Source rules

- A lexical owner must be absent when its scope is left. A function exit,
  including an unhandled throw, requires all available local owners to have
  been consumed or transferred. A caught exception can preserve an outer owner.
- A tag cannot carry an owned payload. Tag identities remain distinct, and the
  first matching catch receives an exception. Catch destinations resolve against
  the outer control stack; a try_table's own label is visible only in its body.
- Calls have a normal edge and an edge for each escaping tag. The summaries are
  a bounded fixed point over concrete calls, retaining recursive propagation and
  locally handled tags. An unknown throw can reach each applicable handler and,
  without a catch-all, the function exit. Imports remain a closed owned boundary.
- Owned operands remain available in **temporary slots** until every later
  operand has completed. Commit consumes those slots. Thus closing or moving
  the original binding does not hide an owner abandoned by a later throwing
  operand. This applies to calls, recur, branches and returns.
- Normal joins and loop entries require identical availability sets. Structured
  loop initializers, simultaneous recur operands and normal exits retain the
  previous [loop contract](selfhost-ownership.md). Native unit-parameter loops
  can also be represented by the graph.
- Native block/if/try_table destinations and `br`/`br_if` transfers accept names
  or numeric depths, including the implicit function label. Catch destinations
  exclude the try_table's own frame, and an if condition runs outside its frame.
  An owned branch result cannot be widened to a shared result. Select, br_table
  and legacy try/@try remain closed in modules using this pass.
- Numeric depths count the two native frames introduced by `@loop`; an
  initializer sees only its outer block, while the body sees both block and
  loop. Branches may cross these frames to an enclosing native destination.
  Native branches/catches targeting either synthetic frame remain closed (229):
  use checked `@recur` for simultaneous loop-state transfer. A native label with
  the same name does not shadow the structured target for `@recur`.
- `throw_ref` retains unknown exception edges. When normal completion of its
  operand has a statically non-null reference type, it adds no null-trap edge.
  Facts come from lexical let/loop types, named or indexed parameters/locals,
  declared call/control results, and explicit non-null operations. The final
  independent validator still checks those types. A specific tag catch cannot
  replace a catch-all for an exception reference whose tag is unknown.
- Possible explicit traps (`unreachable`, nullable `ref.as_non_null`/`throw_ref`,
  and reference casts) have a separate conservative call summary. Catch-all
  filters exception edges, never trap edges. A non-null result annotation does
  not hide a trapping initializer or callee. No assignment/branch refinement of
  nullable locals is assumed. Opaque-layout checks still precede this pass and
  can reject user reference casts with 202.
- Implicit Wasm traps are not exhaustively modeled here or converted to source
  catches or resource-destructor guarantees. These checks do not yet establish
  cleanup of WIT resources across traps or cancellation.
- Implicit copies, discarded owned values, owned local assignment, shared
  storage and physical access to a box representation remain rejected. Both
  inline and external Core exports reject owned signatures until checked ABI
  adapters exist. Successful checking precedes conversion of box operations and
  moves to ordinary GC instructions.

For example, this is rejected even though the call's first argument moved `$x`:

```walz
(module
  (@use "walz:core" (type $box))
  (tag $Failure)
  (func $raise (result i32) (throw $Failure))
  (func $consume (param $value $box<i32>) (param $number i32)
    (@box.close (@move $value)))
  (func $main
    (@let $x (@box.new i32 42)
      (block $caught
        (try_table
          (catch $Failure $caught)
          (call $consume (@move $x) (call $raise)))))))
```

The moved owner is still an uncommitted argument when `$raise` throws. The
exceptional edge cannot leave that temporary live. Returning an owner from a
helper or constructing it inline has the same requirement.

## Independent graph contract

`owner-graph-node` contains `kind`, `slot`, `next`, `start` and `end`. The five
steps are nop, bind, take, absent and finish. A context is a sorted availability
set plus a reachable flag; an unreachable context has an empty set. The JSON
oracle maps it to the existing Lean `Option Context` representation.

The source producer builds an untrusted graph. `owner-graph.analyze` propagates
availability from the entry, rejecting inconsistent incoming contexts. It then
calls the separate `owner-graph.certify` checker. That checker validates every
annotated transition and successor, entry ownership, shape and bounds before
constructing an opaque certificate. A forged context cannot suppress a reachable
edge. Cycles are allowed; this is a finite invariant check rather than bounded
loop execution, and it makes no termination claim.

Bounds remain 4,096 slots and 262,144 graph nodes. Shape validation, analysis and
certificate validation each have finite work budgets; context and successor
comparisons consume work as well as node visits. A large repeated edge list
cannot bypass the 1,048,576-work budget. Source extraction and throw-summary
inference also have bounded work. Errors keep original file/UTF-8 spans and use
227 for ownership, 150 for resource limits, and 229 for unsupported native
control destinations.

The tests compare 220 graphs and 5,063 canonical or deliberately forged
certificates with the unchanged executable Lean v2 contract. The existing
`graph_path_sound` theorem concerns that contract. There is no new theorem
proving that the Walz implementation or source extraction refines it. Source
extraction, summary inference, marker erasure, lowering and runtime behavior
remain trusted. Resources use the separate
[loan kernel](selfhost-resource-loans.md) and
[source contract API](selfhost-resource-source.md). The optional
[Core resource compiler](selfhost-resource-codegen.md) checks bounded exception
paths before generating synchronous destructor calls and using cleanup.
Executable async/cancellation and generated WIT/Component resource adapters
remain outside that subset; host protocols alone do not implement them.

## Reproduce

```sh
just test-selfhost-ownership-control
just test-selfhost-ownership-precision
just test-selfhost-ownership
just test-selfhost-exceptions
just test-selfhost-stage
just test-selfhost-e2e
```

Node runs both compiler transports and checks public arena/ABI counters after
success and rejection. It also runs existing structured box examples through v2.
Chromium runs the new source corpus. The stage gate records the new ownership
cases separately. Schema `walz-selfhost-stages-v5` adds the v16 numeric/rethrow
corpus (20 accepted, including a required trap, and 21 rejected cases). One v15
numeric-catch rejection graduated into this positive group; historical captures
remain unchanged. Accepted bytes and original rejection ranges must match the seed and
both self-compiled stages. Native try_table mixed with high-level ownership is
not yet accepted by the main Rust typed frontend, so native source cases use
Wasm validation/execution and graph-oracle checks rather than claiming an
identical Rust source check.

The two ownership passes share set and nominal-owner classification helpers.
Availability extraction and call summaries also share immutable lexical type facts.
Generic substitution roles and GC operand classification have been factored into
small helpers, preserving binder/type/opaque-access rules.
This also keeps the compiler's sources within the existing 1 MiB input budget;
no source/IR budget was raised for this increment.
