# Self-compiled Core stages

The bounded compiler written in Walz compiles its own supported sources into
Core Wasm. Two successive self-compiled stages reproduce the same bytes. The
ordinary five-operation portable entry also compiles with both stages.

This establishes self-compilation of the current subset. The Rust compiler
remains the main implementation, with broader language, runtime and tooling
coverage. See [remaining parity work](selfhost-parity.md).

For repeated self-build retention, exception cleanup and Playground worker
lifetime checks, see [the memory audit](selfhost-memory.md).

## Run the fixed-point gate

```sh
just build-selfhost-profile target/stages/seed
just verify-selfhost-stages target/stages/run-01 target/stages/seed
just test-selfhost-stage
```

The output directory must be new. The last command builds a fresh seed and runs
the same gate in a temporary directory; it also checks that an existing capture
cannot be overwritten. It is separate from `test-selfhost` because it compiles
the compiler several times. The ordinary runtime test glob includes this gate.

The runner is [`selfhost-stage.mjs`](../runtime/selfhost-stage.mjs). It performs:

1. Load a Rust-built Walz seed through its existing Core+JSPI adapter.
2. Discover and snapshot every dependency of
   [`staged.walz`](../examples/selfhost/staged.walz).
3. Compile those exact files with the seed, producing `stage1.wasm`.
4. Instantiate stage 1 and compile the same files, producing `stage2.wasm`.
5. Independently validate both modules, require no host imports, and compare
   their bytes exactly.
6. Compile `portable.walz` with both stages, require identical validated bytes
   and the five expected Core exports.
7. Run every maintained frontend positive/negative case through the seed and
   both stages. Successful outputs must match byte for byte and execute with
   the expected result or trap. Rejections must retain the same file/code/range.
8. Self-compile the resource-loan checker and source-contract bridge; compare
   complete reports and diagnostics across seed/stage1/stage2.
9. Self-compile the optional resource compiler with all three compilers, require
   byte-identical binaries, then compile and execute its synchronous guest corpus
   with real host registries, failures and repeated calls.

The current v12 corpus has 208 positive and 183 negative cases, including
[box ownership](selfhost-ownership.md). Schema v2 additionally records 10 positive
and 15 rejected [Core-import cases](selfhost-imports.md), including supplied test
hosts for execution. Schema v3 separately records 25 positive and 28 rejected
native exception cases, including rethrows, trap behavior, polymorphic references
and static tag selection. Schema v4 additionally records the bounded
[v2 ownership/control corpus](selfhost-ownership-control.md), separately from
these older groups. Schema v5 adds 20 accepted and 21 rejected numeric-control/
non-null-rethrow cases. The earlier ownership group now has 16 accepted and
16 rejected cases; its numeric-catch rejection moved to the v16 positive group.
Schema v6 additionally self-compiles the independent resource-loan library and
replays its 710 traces; these do not enable new resource source forms. The report
records `resourceLoans` separately and captures the library's source inputs.
Schema v7 additionally captures and self-compiles the check-only resource source
extractor: 14 accepted and 35 rejected v19 source cases, separate from executable
source compilation. Complete path reports and original diagnostics must agree.
Schema v8 adds the v20 source corpus (18 accepted, 38 rejected), static resource
projects (4 accepted, 8 rejected), and 2,857 explicit owned-output contracts.
It records `resourceOutputs`, `resourceProjects` and `resourceProjectRejections`
separately, including exact output owner/type sets and per-event file origins.
Schema v9 records explicit resource exceptions separately: 11 exceptional-call
traces, 15 accepted and 23 rejected source cases, and one accepted static project.
The v21 normal rejection group has 37 cases after a former throw rejection
graduated into the new group. Reports retain normal/escaping completion and
original diagnostics across the seed and both self-compiled checkers.
Schema v10 adds explicit host protocols in the v22 corpus: 13 accepted sources,
27 source/descriptor rejections, two static projects and eight Canonical ABI
witness mappings. Reports distinguish normal, tagged/unknown exception and
propagated cancellation; caller-supplied protocols remain an adapter assumption.
Schema v11 adds the optional [Core resource compiler](selfhost-resource-codegen.md)
and its v23 execution corpus: 23 accepted sources, two static projects and
13 rejections. Its seed/stage1/stage2 compiler bytes must match; generated guests
also match and execute with five host outcomes, three calls per instance. The
report records resource Core cases and executions separately.
Previous captures retain their original corpus. The shared
Rust/bootstrap execution/rejection gate covers 107 positive and 68 negative
cases; these are different gates with different scopes.

## Host boundary

The seed uses a Rust-generated Core+JSPI transport. Self-compiled stages use a
small **Core-only GC test bridge**. JavaScript holds GC values opaquely and calls
Wasm constructors/accessors to transfer file bytes and retrieve results. Node
does file I/O and independent Wasm validation; it does not implement parsing,
linking, expansion, checking or code generation.

The bridge exports byte/file builders, byte accessors, compilation, dependency
discovery and Result inspection. Builders stay local to a request and publish
copied byte snapshots. Host-facing calls expose ordinary bytes/diagnostics;
opaque GC values remain internal to each bridge instance. There are no compiler
host imports or cross-instance GC transfers.

This bridge is not a Canonical ABI or Component adapter. Generating WIT and host
adapters with the self-compiled compiler remains future work. Existing Core+JSPI
and Component adapters for the seed still come from Rust.

The same bridge now also runs in the [Playground](playground.md#choosing-a-compiler).
Its optional `expand` export returns expanded Walz for inspection after successful
compilation; higher-level forms can remain, so this is not a native WAT printer
or a substitute for validation. The browser transfers only bytes and opaque GC
values and never loads a Rust compiler as a fallback for this mode.

## Captures and interpretation

Each capture retains:

- Compiler input bytes, original file labels and SHA-256 records.
- Separate portable-entry, loan-checker, resource-source and resource-compiler
  input snapshots with original labels and hashes.
- The complete case/probe inputs, including exact i64 expectations.
- Seed artifact and recorder hashes, engine/platform and stage output hashes.
- `stage1.wasm`, `stage2.wasm`, `portable1.wasm`, `portable2.wasm` and `report.json`.
- Loan-checker, resource-source and resource-compiler binaries produced by the
  seed and both stages, with separate verification counters.

`status: complete` requires all gates. Failures preserve the failed stage's
diagnostic or assertion. Input bytes are checked again after compilation and
against the saved snapshots. Earlier benchmark inputs and results are unchanged.

Stage elapsed times include different host transports and single cold calls;
they are diagnostic values, not compiler speed ratios. Use the
[matched-input tuning harness](selfhost-tuning.md) for performance comparisons.
Buffer/handle cleanup in the regular adapters has separate tests; it is not a
proof that every guest GC object has been collected.

## Changes that removed the blockers

- Empty result vectors mean unit, for controls and function signatures. Larger
  result vectors remain rejected rather than truncated by this single-result
  backend. The Rust typed frontend also accepts empty vectors.
- Non-final statements receive unit context; an if condition receives i32;
  final branch expressions retain their declared result type.
- Bare variable conditions are distinguished from WAT labels. Single-file
  shorthand selects the frontend, while ordinary supported WAT retains its path.
- Bare numeric literals do not resolve through numeric local-index bindings.
  Explicit `local.get` indices still refer to the original local slots.
- Bitwise/shift aliases, string-to-bytes and explicit string constructors have
  inference coverage without introducing a default integer width or conversions.
  Bare string literals still require an expected string type.
- Statement blocks in the compiler's parser/checker/stack no longer declare an
  unused value result before an unconditional return. The independent Wasm
  stack checks remain strict; general semantic-never propagation through value
  controls remains a separate parity issue.

The scalar alias table recognizes exact ASCII byte spellings. Widths, signed
and unsigned shifts, malformed spellings and ABI retirement are checked in
both adapters. This changes implementation lookup, not operator semantics.
