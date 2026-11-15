# Bootstrap Core function imports

The compiler written in Walz accepts Core Wasm function imports in single-file
and project compilation. These are host instantiation requirements. Static
`@use` still selects Walz source declarations; it does not become a host call.

```walz
(module
  (import "host" "increment"
    (func $increment (param $value i32) (result i32)))
  (func $main (export "main") (result i32)
    (@let $value (type i32) 41
      (call $increment $value))))
```

The resulting Core module needs an `imports.host.increment` function at
instantiation. The inline WAT form is also accepted:

```wat
(module
  (func $answer (export "main") (import "host" "answer") (result i32)))
```

## Contract

- Imports precede defined functions in each source file. They occupy the prefix
  of the Wasm function index space. Calls, numeric indices and exports refer to
  that complete space. Duplicate host module/member pairs remain distinct
  declarations; duplicate function identifiers are rejected.
- Signatures use the existing unit/i32/i64 and GC-reference subset, with explicit
  param/result clauses. Imported functions have no guest body, locals, type-use
  clause or effect contract. Generic imports and other import kinds remain
  unsupported. GC references retain normal Wasm type/identity rules; they are
  not portable WIT values.
- Module/member names are decoded bytes checked as UTF-8 and emitted with byte
  lengths. Their total import-name budget is 1 MiB. Empty names are valid.
  Imports share the existing 1,024-function pool budget.
- A selected import can pass through a relative `@use` and source reexport.
  Dependency function names remain scoped; emitted imports are placed before
  defined functions without changing their relative order. Unselected library
  functions/imports are omitted. Core entry imports remain instantiation
  requirements even if unused.
- `check` counts imports and definitions in the function pool. Function inventory
  records only definitions, matching the binary code section.

Unknown host calls have effects outside the bootstrap vocabulary
`pure/reads/writes/allocates`. A function with one of those bounds cannot call
an import, including through recursion or an intermediate function. Unannotated
functions can call imports. Dead instructions still contribute effects, and an
annotation on the import cannot make it trusted. This is conservative until
the broader effect system is ported to this ordinary entry. Trusted resource
policies are accepted only by the separate resource compiler described below.

Ordinary `compileProject` rejects a module involving owned boxes and host
imports with diagnostic 228. The [v2 exceptional ownership pass](selfhost-ownership-control.md)
does not grant host authority. The optional
[resource compiler](selfhost-resource-codegen.md) separately accepts explicit
policies for resource own/borrow signatures, checks exception paths and emits
synchronous Core handle calls. This does not enable arbitrary owned-box imports.
The main Rust compiler's [native WIT support](wit-borrows.md) has broader coverage.

## Independent IR and emission

`import-ir` contains module/member byte names, in one-to-one correspondence with
the imported prefix of `function-ir`. Imported signatures have empty local/body
lists. `checker.validate-gc-imports` checks this representation, name budgets and
UTF-8, then validates every signature, export and defined body with the normal
independent stack/GC checker. It constructs an opaque module only on success.
An untrusted imported body cannot be skipped by marking it as an import.

The emitter writes function types for the complete pool, an import section for
its prefix, and function/code sections for definitions only. GC type indices
and function type indices remain distinct. Reexporting an import does not add a
wrapper. Modules without imports retain their original section layout.

Malformed/unsupported imports and closed ownership boundaries use 228. Invalid
UTF-8 uses 108, bounded effect violations use 123, and ordinary signature/operand
errors keep their existing codes. Project symbol resolution can report duplicate
names as 201 before the lower-level checker reports 102.

This emits Core Wasm, not Component adapters, JSPI wrappers, a WIT world, or a
WASI runtime. Host throws propagate according to Core instantiation semantics;
source catches use [native try_table](selfhost-exceptions.md). Ordinary
compilation keeps owned host boundaries closed; policy-aware synchronous resource
execution uses its separate entry. Memory/global/table/tag imports,
externref/function-reference signatures, native async and generated WIT/Component
resource adapters remain future work.

## Reproduce

```sh
just test-selfhost-imports
just test-selfhost-syntax
just test-selfhost-profile
just test-selfhost-stage
just test-selfhost-e2e
```

The suite covers both compiler transports (Core+JSPI and Component), scalar and
GC calls, selected libraries, index/UTF-8 handling, imported exports, host failure,
missing imports, malformed raw IR and effect rejection. Standard WAT reference
checks write numeric constants and inline clauses in canonical WAT form; the
Walz shorthand case uses the Rust typed frontend. Chromium runs the same
Core-import corpus. Stage schema `walz-selfhost-stages-v2` introduced separate
import cases; the current [v11 gate](selfhost-stages.md) retains that group and
compares the seed with both self-compiled stages. Earlier captures keep their
original schemas and inputs.
