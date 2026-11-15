# Bootstrap native exceptions

The compiler written in Walz checks and emits native Wasm exceptions: defined
`tag`s, `throw`, `throw_ref` and `try_table`. Folded WAT and typed project sources
use the same independent IR validator. Bounded exceptional box ownership uses
[the v2 graph checker](selfhost-ownership-control.md). A separate
[resource compiler](selfhost-resource-codegen.md) emits synchronous Core cleanup;
generated WIT/Component resource adapters remain future work.

```walz
(module
  (tag $Failure (param i32))
  (func $main (export "main") (result i32)
    (block $caught (result i32)
      (try_table (result i32)
        (catch $Failure $caught)
        (throw $Failure (i32.const 42))))))
```

`main` returns 42. A normal completion returns the body's value. A matching
exception branches to `$caught`, carrying the tag's arguments. A trap, such as
`unreachable` or `throw_ref (ref.null exn)`, escapes even `catch_all`.

## Source contract

- Tags have zero or more parameters from the integer/reference subset and no
  results. Named/anonymous tags,
  numeric tag indices, grouped parameter types, inline exports and
  `(export "name" (tag $Tag))` are supported. Tag identifiers have their own
  namespace, separate from functions and types. Identical signatures do not
  merge tag identities.
- Static libraries publish `(tag $Tag)` with `@export`; a relative `@use` selects
  the tag, optionally under an alias. Dependencies retain their tag identity
  across aliases and selected functions. Payload types are normalized through
  ordinary type specialization. Generic functions may throw concrete tags;
  generic tags and imported tags are not supported.
- `try_table` has an optional label and unit or one result. Catch clauses precede
  the body. Its own label is visible in the body, but catch destinations resolve
  against the **outer** label stack. A loop destination has the loop's parameter
  vector, currently empty in the bootstrap subset.
- `catch` transfers the tag parameters; `catch_ref` appends a non-null exception
  reference. `catch_all` transfers no values; `catch_all_ref` transfers one
  non-null exception reference. Arity must match the destination, and each transferred type must be a
  subtype of its corresponding destination type. The single-result control limit means a nonempty payload plus an
  exception reference cannot yet be caught by one destination.
- `(ref exn)`, `(ref null exn)` and `exnref` use the exception reference hierarchy.
  They are distinct from GC `any`/`eq` references and the GC `none` bottom.
  `throw_ref` accepts a nullable exception reference; null traps. Exception
  references can remain in guest locals, including typed let bindings.
- Clause order and tag identity are emitted unchanged. Unknown or malformed
  catches, bad indices and type mismatches are checked even in dead code.

These rules follow the [Core exception validation rules](https://webassembly.github.io/spec/core/valid/instructions.html).
The tests also use the repository's pinned `wat`/`wasmparser` reference and execute
both outputs. No legacy `try`/`catch` syntax or high-level `@try` macro is added in
this increment. Block parameters, multi-result control and tag type-use clauses
remain outside the bootstrap subset.

## Effects and ownership

A direct or transitive `throw`/`throw_ref` has an effect outside the bootstrap
`pure/reads/writes/allocates` vocabulary. Such a bounded function is rejected,
including when a local `try_table` catches the exception. Unannotated functions
can throw. This conservative analysis will need escaping-tag information before
locally handled throws can satisfy a bound. A catch does not make an unknown
host import pure.

Modules involving owned boxes and native exceptions now use the
[v2 ownership graph pass](selfhost-ownership-control.md). It checks catch/jump
edges, escaping calls and uncommitted owned operands before erasing markers.
The pass has its own documented limits; unsupported control forms stay closed.
The separate [resource source contract API](selfhost-resource-source.md) checks
bounded normal and explicit unit-tag exception paths. The optional
[Core resource compiler](selfhost-resource-codegen.md) also accounts for catchable
host failures and emits once-only cleanup across native catch transfers. It
requires explicit policies and a narrower source subset; generated WIT/Component
resource adapters and executable async cancellation remain pending.

## Independent representation and limits

`tag-ir` stores a parameter vector. `try-ir` stores a result and immutable
`catch-ir` descriptors; a `try_table` instruction indexes that pool.
`checker.validate-exceptions` checks metadata, import declarations, signatures,
exports, operands and catch destinations before constructing the opaque module.
Every use of a descriptor is checked against its actual control context.

The bounds are 1,024 tags, 256 parameters per tag / 8,192 total, 262,144 try
records and total catch records, and 1,048,576 catch visits across instructions.
Reusing one descriptor charges its clauses again, so a small forged pool cannot
multiply validation work without limit. Function/tag exports share the existing
1,024-name and 1 MiB UTF-8 name budgets. Existing instruction and control-depth
limits continue to apply.

The encoder emits tag signature types, the tag section in native section order,
tag exports and native exception opcodes. Its internal heap IDs are translated
to binary heap types explicitly. Guest exception references do not become WIT
values. The compiler transports remain Core+JSPI and Component; the generated
program is Core Wasm. Tests cover host exception identity and unhandled native
tag payloads without introducing an exception runtime.

Diagnostic 229 means an invalid/unsupported exception form or an unsupported owned
control destination; 230 means an unknown tag. Existing operand/control/effect diagnostics
remain in use. Earlier project name resolution can reject a duplicate or missing
type-use symbol before the lower-level exception checker runs.

## Reproduce

```sh
just test-selfhost-exceptions
just test-selfhost-stage
just test-selfhost-e2e
```

The native exception corpus is separate from earlier frontend/import captures.
These cases were introduced with stage schema `walz-selfhost-stages-v3` and
remain in the current [v11 fixed-point gate](selfhost-stages.md), comparing the
seed and both self-compiled stages, including original rejection ranges. Node tests exercise
both compiler transports, forged IR, descriptor work limits and ABI cleanup;
Chromium executes the same source corpus and checks zero live arena allocations.
