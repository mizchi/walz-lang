# Synchronous Core resource compilation

The optional `compiler.compile-resource-project(files, policies)` entry compiles
bounded resource programs to executable Core Wasm. It lives in
[`resource-compiler.walz`](../walz/codegen/resource-compiler.walz), separately from
ordinary `compileProject`, because host authority must be supplied explicitly.
It adds no source syntax. WIT/Component adapter generation and asynchronous
resource execution remain future work.

```walz
(module
  (type $File (@resource "test:files/host#file" $close))
  (import "files" "make" (func $make (result (@resource $File))))
  (import "files" "read" (func $read (param $f (@borrow $File)) (result i32)))
  (import "files" "close" (func $close (param $id i32)))
  (func $main (export "f") (result i32)
    (@using $f (call $make)
      (call $read $f))))
```

Supply these trusted resource-policy descriptors separately:

```json
[
  {"module":"files","name":"make","identity":"test:files/host#file","operation":1,"params":[],"result":3,"suspends":0},
  {"module":"files","name":"read","identity":"test:files/host#file","operation":2,"params":[4],"result":1,"suspends":0},
  {"module":"files","name":"close","identity":"test:files/host#file","operation":3,"params":[1],"result":0,"suspends":0}
]
```

The emitted imports have signatures `make: () → i32`, `read: i32 → i32`, and
`close: i32 → ()`. The embedding owns the numeric handle registry. Successful
factories must publish fresh live owners; borrowed calls cannot retain handles
past return; destructors must consume a handle before invoking fallible cleanup.
These obligations are trusted host behavior, not properties inferred from JS.
A failed factory must retire any unpublished partial allocation itself.

## Checks before erasure

The pipeline resolves selected static modules and resource/destructor identities,
validates synchronous host signatures, and checks every normal and catchable
exception path with the independent resource-loan kernel. Every retained host
call may raise an unknown Core exception. A successful factory creates an owner;
a failed factory creates none. Close consumes the owner on both normal and
exceptional completion. Ordinary lexical owners stranded by another failing
factory, reader, or destructor are rejected.

Only that successful check constructs the opaque `resource-core-checked` value
accepted by the lowerer. It translates resource types to i32 handles and produces
native folded WAT trees with original file/range origins. The existing independent
Core type/stack checker validates those trees before the existing emitter runs.
JavaScript only copies inputs/outputs, discovers files and supplies the host.

The supported grammar is the bounded [resource source subset](selfhost-resource-source.md),
including owned helper results, borrowed helper parameters, immutable scalar
locals, i32/i64 operations, if/block expressions and unit native tags/catches.
All retained imports must have `suspends=0`. Core exports accept and return only
unit/i32/i64 values; exporting an own/borrow handle is rejected with 228 until a
typed external adapter can preserve its authority. Missing policies and async
ports also use 228. Other errors retain their original source code/file/range.
The existing path/depth/work and Core IR budgets still apply.

Static checking still enumerates bounded paths. Entirely unreachable continuations,
always-abrupt initializers/conditions, non-final throwing operands, recursion,
loops, payload tags and source exception references remain closed. Recoverable
exceptions exceed the current bounded effect vocabulary even when caught;
annotations do not silently gain a new permission.

## Cleanup and exceptions

`@using` lowers to native `try_table`, `catch_all_ref`, and `throw_ref` with a
private active flag per scope. The flag is cleared before calling the destructor.
Normal returns and unwinding close nested scopes in reverse order, once each.
Catch destinations outside a using scope receive fresh trampolines that close
the scopes they exit before branching to the original destination. Destinations
inside an outer scope retain that outer owner. Fresh names avoid source bindings.

An exception is rethrown by reference, preserving its identity when cleanup
succeeds. A destructor exception replaces the pending exception; remaining outer
scopes still close. True Wasm traps are uncatchable and do not execute these
handlers. After a trap the embedding must retire its task/store registry and
stop using the failed instance. This is not a guarantee of cleanup after arbitrary
traps or a complete Canonical ABI adapter. No resource runtime or host registry
is linked into the generated Core module.

## Build and verify

The standalone bridge has no host imports:

```sh
just build-selfhost-resource-compiler
just build-selfhost-profile target/selfhost-profile/compiler
# Save the source and policy above as program.walz and policies.json.
just compile-selfhost-resource program.walz policies.json target/program.wasm
just test-selfhost-resource-codegen
just test-selfhost-stage
just test-selfhost-e2e
```

`runtime/selfhost/resource-compiler.mjs` exposes
`openResourceCompiler(binary) → compile(files, policies)` using JS strings in
policy descriptors. The Component/Core+JSPI fixture exposes
`api.compileResourceProject(files, policies)` with byte fields, consistent with
the existing resource checker. Both return `result<bytes, project-error>`.

The v23 execution corpus contains 23 accepted sources, two selected/reexported
projects and 13 rejected sources. Each accepted guest runs repeatedly with
normal calls, reader failure, first/second factory failure and destructor
failure. Tests inspect live handles, drop order, exception identity and compiler
ABI cleanup. Additional Node witnesses distinguish a real Core trap from a
catchable host exception and check a destructor failure during unwinding.
Chromium repeats the execution corpus through both compiler transports. Stage
schema v11 snapshots the optional compiler's sources and compares its complete
emitted bytes, guest output and diagnostics across the seed and both self-built
stages. These finite tests do not prove universal source-to-Core refinement or
host implementation correctness.

The completed local capture `target/selfhost-resource-v23-r2-stages` uses schema
v11 and records 1,125 guest executions. The optional compiler is 414,537 bytes;
seed/stage1/stage2 all have SHA-256
`8307727bcf564af3078b3d3ac04eaed8b23d0c8868a658390bb424944b3850d2`.
The ordinary stage compiler remains 562,386 bytes with its preceding byte hash.
Node resource tests, Chromium, the loan/Lean checks, `just check`, documentation,
skill and format checks passed. An additional existing Rust `selfhost` integration
run was stopped after eight minutes with one test passed and two still running;
that run is not counted as passed. These sizes describe these captured bridge
artifacts, without claiming a compilation or guest performance improvement.
