# Rust / bootstrap feature parity

The goal is to compile the same supported Walz source independently and obtain
matching observable behavior and checked contracts. The bootstrap compiler must
not fall back to the Rust compiler for parsing, expansion, type checking or code
generation. Unsupported safety/ABI contracts remain errors until their validators
and lowering exist.

## Current status

The Rust compiler remains the main implementation. The self-hosted compiler
runs its own parser, frontend, independent validators and emitter in Wasm GC.
Rust builds the initial seed and the compiler's Core+JSPI/Component transports;
those transports do not mean that a self-hosted guest is emitted as a Component.

| Area | Implemented in the self-hosted compiler | Remaining boundary |
| --- | --- | --- |
| Frontend and core | Selected static modules, aliases/reexports, bounded monomorphization, fixed forms, named construction, minimal core and hygienic expression macros | Full user enum/closure/pattern syntax and production collections/views/JSON APIs |
| Core backend | Unit/i32/i64, bounded recursive GC types, Core function imports, native tags/throw/throw_ref/try_table and independent IR validation | Floats, SIMD, memories/globals/tables, function/external references, block parameters, multiple results and flat WAT |
| Effects and box ownership | GC effect bounds; explicit box moves/consumption, calls/returns, joins, structured loops and bounded native exception graphs | Full effect/ownership/proof parity, including escaping-tag and polymorphic effects |
| Resource execution | Separate `compile-resource-project(files, policies)` entry; typed own/borrow, owned helper results, selected modules and synchronous Core calls with exception-safe using cleanup | Explicit trusted host policies required; async ports and raw own/borrow exports rejected; no generated WIT/Component resource adapters |
| Async resource contracts | Independent loan traces and bounded source/host protocol checks for suspension, reborrows, return/cancel races and delayed cancellation resolution | Contract checking only; executable async/task cancellation, post-return and canonical buffer lifetimes remain |
| Self-compilation and browser | Byte-identical consecutive Core stages, portable entry and optional resource compiler; selectable self-built Playground engine | Subset self-compilation, not full Rust feature parity; the optional policy-aware entry is not exposed in the Playground |

The completed v23 resource stage capture checks 23 accepted sources, two static
projects and 13 rejected sources; seed/stage1/stage2 also agree over 1,125 guest
executions. Node and Chromium exercise both compiler transports. See
[the execution contract and recorded checks](selfhost-resource-codegen.md) and
[the fixed-point gate](selfhost-stages.md) for scope and provenance. These finite
checks do not prove universal compiler refinement or arbitrary host correctness.

## Completed frontend additions

- [x] Function/type import aliases and explicit reexports, preserving declaration
  identity, opaque access and the original native function/type index spaces.
- [x] Built-in Add/Sub/Mul/Div/Eq/Ord/Logical/Bitwise/Shift constraints for the
  current i32/i64 subset. Logical accepts only i32. Macro guards and generic
  constraints use the same implementation. Empty/unknown clauses are errors.
- [x] Named struct construction with `@struct.new`, curly field groups and
  `@$Type::{...}`, including generic types. Evaluate each initializer once in
  written order, then construct in declaration order. Reject missing, duplicate,
  unknown and anonymous fields, foreign opaque layouts and type mismatches.
- [x] A maintained differential corpus: compile identical shared-syntax inputs
  with Rust and the bootstrap compiler, validate and execute both binaries, and
  require rejection of negative cases. Bootstrap native-index regressions are
  separate because the Rust typed `@use` path requires named references.

- [x] Bounded large-definition caches, valid unit returns and flat short-circuit
  chains. Check distinct definitions versus repeated calls, original evaluation
  order, skipped traps, rejected skipped type errors and finite budgets.

- [x] Request-local frontend counters, file-level work attribution and classified
  expansion limits. Cache resolved function signatures and return types without
  caching failures or crossing nominal/opaque boundaries. Preserve selected
  comparison binaries and ordinary diagnostics. See [profiling](selfhost-profiling.md).

- [x] Checked i8/i16/i32 array-to-bytes snapshots, selected-range checks,
  snapshot independence and source-order evaluation. Reject nullable bindings
  before nullable physical storage; preserve subtyping and loop branch depth.
  Execute the maintained production `bytes.concat` source with the bootstrap.

- [x] Concrete layout/field reuse and sparse iterative SCC ordering. Bound the
  graph at 1,024 vertices/65,536 edges, retain explicit-rec groups and inheritance
  order, reject parent cycles and preserve original numeric type references.
  Independent graph oracles cover 1,024-node chains/rings in both adapters.

- [x] Direct, bounded postorder syntax assembly for compilation and macro query
  validation. Preserve decoded bytes and original UTF-8 source ranges; retain
  the independent checker. See [syntax assembly](selfhost-syntax.md).

- [x] Request-local same-origin atom sharing, bounded logical visits and validated
  indexed-arena reuse. Keep byte-identical output and diagnostics; test cache
  growth, source distinctions, invalid index hints and success/rejection cleanup.

- [x] Checked closed record/tuple ABI views, trusted core carrier identities,
  memoized shape/layout facts and bounded expansion. Preserve opaque ownership,
  original annotation ranges and independent instruction checking. See
  [the ABI contract](selfhost-abi.md).

- [x] Empty result vectors, statement/condition/result contexts, bare variable
  conditions and numeric literals distinct from explicit local indices. Infer
  bitwise/shift aliases and string/byte values; retain independent rejection of
  bad operands and unsupported multiple results.
- [x] Self-compile the current Core compiler and portable entry; compare stage
  1/2 binaries and run the maintained corpus against both. Rust still builds
  the seed and host adapters. See [the fixed-point gate](selfhost-stages.md).

## Backend and ownership progress

Each item needs positive execution, negative validation and original-range tests.
ABI changes also need successful, exceptional and cancelled cleanup checks.

- [ ] Complete the source forms: user enums/match, field patterns and updates,
  newtypes, closure/callable constraints and the remaining reader/Watz syntax.
- [ ] Complete scalar and SIMD instructions: exact float-literal parsing,
  rounding/NaN/signed-zero behavior, conversions, v128, block parameters and
  multiple results. Extend the independent IR validator and binary emitter.
- [x] Add Core function imports with checked signatures/names, index-prefix
  handling, both WAT spellings and source-module selection. Keep host effects
  conservative and owned boundaries closed; see [imports](selfhost-imports.md).
- [ ] Add memories, globals, tables, function/external references and
  flat WAT; preserve native indices, initialization order and shared identity.
- [ ] Complete recursive GC type equivalence while retaining nominal/opaque
  boundaries and rejecting malformed subtype declarations.
- [ ] Port the production core APIs: dictionaries, views, string/byte operations,
  JSON and collection libraries. Measure representation costs independently;
  the current balanced-tree bootstrap core has different storage/layout costs.
- [x] Port bounded shared-payload box ownership: independent v1 kernel,
  move/close/own match, scoped consumption, calls/returns, branch joins and
  structured loops/recur. For/for-each expand before checking every backedge.
  See [the ownership subset and limits](selfhost-ownership.md).
- [x] Port the v2 availability graph and bounded native exception extraction,
  including escaping calls, pending owned operands and named exits. Check
  against the unchanged Lean model; see [control](selfhost-ownership-control.md).
- [x] Validate native numeric control depths and typed non-null rethrows in the
  exceptional ownership subset, with independent explicit-trap call summaries.
- [x] Add the independent [resource-loan trace kernel](selfhost-resource-loans.md),
  checking nominal identity, reborrows and delayed cancellation resolution.
  The [source contract API](selfhost-resource-source.md) extracts bounded normal
  and explicit unit-tag exception
  paths using trusted typed policies, including owned helper results and
  selected static modules with original file diagnostics. Explicit
  [host protocols](selfhost-resource-hosts.md) add non-trapping Core failures and
  a propagated-cancellation policy. Exhaustive host inference and executable
  WIT/resource adapter generation remain separate work.
- [x] Add optional [synchronous Core resource compilation](selfhost-resource-codegen.md)
  with explicit policies, exception-aware ownership proof, native cleanup/catch
  transfers and independent Core validation before emission. Self-compile the
  optional entry separately; ordinary `compileProject` does not assume authority.
- [ ] Port full effect, ownership/borrow/resource and independent proof checks.
  Do not erase moves or accept unsupported owned carriers through macros.
- [x] Add native tags, throw/throw_ref, try_table and exception references with
  independent IR validation and emission. Keep bounded effects conservative and
  unsupported forms closed; see [exceptions](selfhost-exceptions.md).
- [ ] Add high-level exception forms and escaping-tag effects, then
  async/Future/Stream/task cancellation and join semantics.
- [ ] Add Core+JSPI/Component ABI generation, WIT, explicit constructors,
  `instantiate`/`@connect`/`@expose`, resource identities and memory inspection.
- [ ] Add threads/atomics, shared-memory ownership and restricted race contracts.
- [ ] Port optimization and advisory passes with behavior-preservation checks;
  preserve traps, float rules, effects, reference identity and cleanup.
- [ ] Expand diagnostics/type information and CLI/LSP/ESM/Playground integration.
- [ ] Extend control-flow parity, including semantic-never propagation through
  value controls while preserving declared signatures and checked branch targets.

## Immediate resource follow-up

1. Implement WIT/resource adapters for the checked protocols, including
   cancellation before start, post-return and canonical buffer retirement.
2. Separate static validation from bounded path enumeration before widening
   unreachable code, always-abrupt expressions, throwing operands and tag payloads.
3. Port executable async/task cancellation, Future/Stream carriers and
   WIT/Component output to the self-hosted compiler.

The broader unchecked items above remain separate parity work. The ordered
implementation checklist is in [TODO.md](../TODO.md#self-hosting-compiler-parts).

## Running the current gates

```sh
just test-selfhost-parity
just test-selfhost-front
just test-selfhost
just test-selfhost-e2e
just test-selfhost-resource-codegen
just test-selfhost-resource-source
just test-selfhost-resource-loans
just test-selfhost-stage
just test-selfhost-bench
```

The shared Rust/bootstrap gate combines `runtime/selfhost-front/parity.mjs`
with focused frontend corpora. It compares 107 successful inputs and 68 rejected
inputs with Rust, separately from the v12 frontend stage corpus. Resource-limit cases and WAT cases with numeric local indices,
labelled if or multiple statements in a branch remain separate; Rust's typed
`@use` path does not yet accept those forms.
The ordinary corpus also checks both host adapters, UTF-8 ranges and
ABI retirement. Recorded scalar benchmarks retain their original inputs and
contracts; a new correctness corpus is not a new performance measurement.

Full feature parity is still incomplete. See [the frontend limits](selfhost-frontend.md)
and [independent checker/codegen contracts](selfhost.md) for the present boundary.

The earlier array-to-bytes, ordering, syntax-assembly and source-ABI boundaries
are resolved. The current bounded compiler self-compiles, with byte-identical
stage 1/2 and portable outputs. Its 208 positive and 183 negative frontend cases
also agree across the seed and both self-compiled stages. Checked source views
and the Core GC test bridge do not implement WIT or general host adapters.
See [the stage gate](selfhost-stages.md), [checked ABI views](selfhost-abi.md)
and [tuning measurements](selfhost-tuning.md).
