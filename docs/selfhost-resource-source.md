# Bootstrap resource source contracts

[`resource-source.walz`](../walz/frontend/resource-source.walz) extracts
resource contracts for bounded normal and explicit native exception paths from
Walz source and checks every generated trace
with the independent [loan checker](selfhost-resource-loans.md). This is a
check-only library API. It does not enable resource code generation in
`compileProject`, replace full compiler validation, or generate WIT adapters.
The separate [synchronous Core resource compiler](selfhost-resource-codegen.md)
now uses this checker with exhaustive catchable host-exception paths before
lowering and independent Core validation.

```walz
(module
  (type $File (@resource "test:files/host#file" $close))
  (import "files" "make" (func $make (result (@resource $File))))
  (import "files" "read" (func $read (param $f (@borrow $File)) (result i32)))
  (import "files" "close" (func $close (param $id i32)))
  (func $twice (param $f (@borrow $File)) (result i32)
    (@effect host reads suspends)
    (+ (call $read $f) (call $read $f)))
  (func $main (result i32) (@effect host reads writes allocates suspends)
    (@using $f (call $make) (call $twice $f))))
```

The separate policy identifies `make` as a synchronous owner-returning factory,
`read` as a suspending borrowed call, and `close` as the synchronous destructor
for that exact resource identity. The source cannot grant itself this authority.
The example requires that policy; source text alone is not a trusted WIT binding.

## API and authority

`resource-source.check(sourceBytes, policies)` returns an opaque
`resource-source-checked` value or an original `project-error {file, code, start,
end}`. `resource-source.report(checked)` exposes a read-only report with the
number of validated signatures, including imports. Each path contains a function
name, immutable loan events, a parallel `files` list of original file indices,
and `outputs: list<{owner, identity}>`. `completion` is 0 for normal completion,
1 for an explicit source tag, 2 for an unknown Core exception, and 3 for
propagated cancellation. `exception` is the local tag declaration index only
for completion 1 and is otherwise -1. Caught exceptions have normal completion
at the function boundary. This single-module API uses `file=0`.

The opt-in `resource-source.check-hosts` and `resource-project.check-hosts` APIs
add caller-supplied [host lifetime protocols](selfhost-resource-hosts.md). They
distinguish Core exception unwinding, confirmed Component cancellation and
normal returns that race a cancellation request, without adding source syntax.

`resource-project.check(files, policies)` accepts the existing `source-file
{path, source}` records and returns the same opaque checked value. The first file
is the entry module. Relative `@use`, selected names, aliases, reexports and
`@lib` privacy follow the static linker. Resource types and their destructor
functions are renamed together; aliases preserve their declaration identity.
An opaque type can be reexported with `type`; declaring it `opaque` again requires
a local definition, as in Rust. Errors keep the original file and UTF-8 range.

All entry declarations are checked. Library declarations are retained by a
dependency closure from the entry, including referenced resource types and
destructors. Unused library imports do not require host authority. Library
initialization is rejected before selection; non-declaration forms are retained
for validation. This selection is not an execution-time resource cleanup pass.

A `resource-binding` has these fields:

| Field | Meaning |
| --- | --- |
| `module`, `name` | Exact decoded Core import strings, as bytes. |
| `identity` | Canonical WIT resource key supplied by the trusted caller; empty for ordinary scalar imports. |
| `operation` | 0 scalar call, 1 typed owner factory, 2 borrowed call, 3 destructor. |
| `params`, `result` | Modes: unit=0, i32=1, i64=2, own=3, borrow=4. |
| `suspends` | Exactly 0 or 1. Factories and destructors must be synchronous. |

Every source import needs a matching policy entry and signature. Typed resource
ports must use the resource identity associated with their source declaration.
Each resource requires its declared destructor to resolve to the same identity
with an `i32 → unit` synchronous close policy. Duplicate ports/destructors,
unknown imports, mode mismatches and conflicting resource declarations are
rejected. Names, source `@custom` annotations and arbitrary table indices cannot
provide authority. The source declaration's key must match the trusted policy;
WIT parsing, connection/alias canonicalization and policy authentication remain
outside this API.

[`resourcePoliciesFromBindings`](../runtime/selfhost/resource-policy.mjs) adapts
the existing typed `BindingPolicy` JSON, including the native WIT borrow fixture.
It preserves own/borrow identity and actual suspension, and rejects unsupported
raw numeric factories, readers and borrowed aggregate signatures. The guest
checks the resulting descriptors independently. It does not infer a WIT world
from arbitrary JSON. A production integration must supply WIT-validated metadata.

## Supported source subset

- A `(module ...)` entry, named functions and parameters, standard external or
  inline function imports, and one unit/i32/i64/owned-resource result for defined
  functions. The project API also resolves selected static `@lib` dependencies.
- `@resource` declarations, own/borrow parameter types and typed factory results.
  Value type aliases and `$borrow<$File>` work; the compact spelling requires
  explicit `(@use "walz:core" (type $borrow))` in the declaring file. Other core
  data types and source generics remain outside this resource subset.
- Immutable scalar/owned `@let`, explicit type annotations, `@move`,
  `@resource.close`, `@using`, direct calls and scalar parameter references.
- Folded constants, nop/drop, typed block/if and the fixed `+`, `-`, `*` operators.
  Extra operands, invalid arm heads and mismatched control result types are
  rejected rather than skipped. Stored/captured borrows and borrow let aliases
  remain rejected.
- Named unit tags, `throw`, and `try_table` with ordered `catch`/`catch_all`
  clauses targeting an enclosing named unit block/try. Tag aliases through
  static modules retain identity. Tags with payloads, imported tags, numeric
  destinations and exception references remain closed.
- Optional effect bounds. Calls propagate required `host`/`suspends`, including
  nested helpers and implicit using cleanup. `pure`, duplicate/unknown bounds
  and missing required permissions are checked. Mutable GC operations and other
  semantic effects are outside this grammar, not accepted without analysis.

Each retained defined function is checked independently, including unused entry
helpers.
Symbolic callers supply owner parameters and lend borrow parameters. Internal
calls are expanded with checked parameter/result types; borrowed arguments
become reborrows. `@using` creates a scoped loan, resolves it before dropping
its owner, and checks that its result is shared. Synthetic caller retirement
models the boundary contract; it does not execute a host destructor.

Both arms of every if are checked, even for a constant condition. Expressions
and arguments are processed in source order. A suspending import retains its
borrow until modeled normal return and caller resolution. A later use of a
moved owner, a leaked owner on either branch, returning a borrow, or closing a
borrow is rejected before constructing the opaque checked value.

Defined helpers may return owned resources explicitly:

```walz
(func $new (result (@resource $File)) (call $make))
(func $identity (param $f (@resource $File)) (result (@resource $File))
  (@move $f))
```

Each normal return declares its exact output owner and resource identity in the
loan contract. The checker verifies that this is the entire remaining ownership
set and that every call has resolved. Extra leaked owners, consumed outputs,
owner copies without a move, type mismatches and outstanding loans are rejected.
Outputs transfer authority to the caller; no synthetic drop is inserted to make
a leaking helper pass. Owned block/if results follow the same rule on every arm.

## Explicit exceptional paths

```walz
(tag $Failure)
(func $fail (param $f (@borrow $File)) (result i32)
  (block (result i32)
    (drop (call $read $f))
    (throw $Failure)))
(func $main (result i32)
  (block (result i32)
    (block $caught
      (try_table (catch $Failure $caught)
        (@using $f (call $make) (drop (call $fail $f)))))
    42))
```

The borrowed helper releases its received reborrow before reporting exceptional
completion. Its caller observes resolution before the using scope releases its
own received loan and drops the owner. Each enclosing using scope follows this
order on normal completion, an escaping throw, or an outward catch transfer.
A lexical owner from ordinary `@let` is not implicitly dropped: it must still
be consumed on every escaping path. An owned argument evaluated before a later
throw remains live until the call is entered, so abandoning that temporary is
rejected. Unhandled exceptions declare no returned owners.

Catch targets resolve against the outer native control stack. A try's own label
is visible to its body, not its catch clauses. Calls have separate control
scopes; a callee cannot branch to its caller's labels. Every clause is validated
even when it does not match a generated throw. The first matching tag or
catch-all wins. Locally caught throws still exceed the current bounded effect
vocabulary, matching the existing conservative exception checker.

Static result types and actual completion are tracked separately. A call,
block, if or try retains its declared result even if the explored path throws;
`throw` itself is polymorphic. For example, a unit block containing only a
throw cannot satisfy an i32 function result. Constant operands must be numeric
atoms, so `i32.const` cannot hide a local read or another expression.

This producer checks remaining code through normal predecessors. Abrupt paths
skip subsequent statements when another normal path validates that continuation.
An entirely unreachable continuation, an initializer/condition with only abrupt
paths, or a non-final call argument that throws is conservatively rejected with
230. This prevents unchecked dead source from being accepted; a separate static
pass is needed before widening this subset.

## Boundaries and limits

The default APIs check **normal and explicit unit-tag exception paths**.
The opt-in host APIs additionally check the supplied non-trapping host outcomes,
including a propagated cancellation policy. They do not infer exhaustive host
behavior, certify traps, or establish destructor/adapter execution. These
checker APIs return reports rather than executable output. General return/branches,
loops, recursion, closures, mutable locals/GC storage, generics and async endpoint
carriers remain closed in their source grammar. A normal continuation for an
unlisted host port is an assumption, not a claim that a host cannot fail.
Cancellation before entry, arbitrary parallel schedules and canonical buffer
retirement remain outside the host protocol subset.

The separate [Core resource compiler](selfhost-resource-codegen.md) supplies
conservative normal/exception contracts for all retained synchronous host ports,
checks the resource program, lowers scoped cleanup and validates Core IR before
emitting executable bytes. It rejects async ports and raw own/borrow exports.
The production Rust/native backend still supplies the broader WIT/Component
adapters and executable async resource support.

Source limits remain 1 MiB, 65,536 syntax nodes and 128 nested lists. This API
also bounds root declarations at 1,023, policy entries/parameters at 256, alias
normalization at 16 steps, call analysis at depth 64, expression analysis at
128, and each expression's expanded paths at 128. Fresh owner/loan/call and trace
limits come from the loan kernel. The evaluator charges event-prefix copies
against its 1,048,576-work limit; declaration tables have separate finite bounds.
Conservative rejection at a bound is error 150. No existing source/IR budget was
raised. The project API retains the linker's 64-file and 1 MiB total source
limits; dependency selection has its own 1,048,576-atom-visit budget.
Catch metadata lookup and per-path routing also consume evaluator work.

Other errors retain original UTF-8 ranges: 104 malformed form/arity, 110 type,
112 unresolved name, 123 effect, 206 duplicate identity/name, 227 ownership or
borrow escape, 228 policy/port/destructor, and 230 an unsupported source form.
Static projects also retain linker errors such as 200 missing file, 201 invalid
selection/export, 203 dependency cycle and 223 forbidden library initialization.
Trace type IDs identify resource declaration positions in the captured source;
they are local IDs derived only after matching canonical policy identities.
They are not physical Component resource-table indices.

## Checks and reproduction

```sh
just test-selfhost-resource-source
just test-selfhost-resource-loans
just test-selfhost-stage
just test-selfhost-e2e
```

The v21 source groups, retained in v22, have 18 accepted and 37 rejected normal-source cases,
plus 4 accepted and 8 rejected static projects. Its separate exceptional group
has 15 accepted and 23 rejected sources and one accepted static project; the old
explicit-throw rejection graduated into this group. Node runs both
transports, checks every generated successful trace with the executable Lean
model, tests policy forgery/signature failures and a path-budget counterexample,
and checks zero public arena/ABI allocations after success and rejection.
Unicode comments verify original byte ranges. The production Rust checker is a
second oracle for the shared accepted examples/projects, 13 shared source
rejections and filesystem-representable project rejections;
intentionally narrower source forms are kept separate. The v18 identifier case
exposed a Rust/WAT identifier acceptance difference; its interrupted stage
capture is retained, and v19 uses comments for the UTF-8 test.

The existing native WIT `BindingPolicy` fixture also drives a source example
with nested borrowed calls. Chromium repeats the source acceptance/rejection
corpus on both transports. Eight scalar control witnesses additionally check
Wasm type/catch behavior against pinned `wat`/`wasmparser` and native execution;
these are control witnesses, not execution tests of the resource adapters.
The v22 host group adds 13 accepted sources, 27 source/descriptor rejections,
two module projects and eight Canonical ABI witness mappings. Stage schema v10 captures the source-checker inputs
and compares its emitted Core bytes and complete reports/diagnostics across the
seed and both self-compiled stages, separately from ordinary source compilation
and the v17 loan traces, v2 output contracts and 11 exceptional-call traces.
Existing v19/v7, v20/v8 and v21/v9 captures remain
unchanged. These checks do not constitute a new universal source
extraction/refinement proof.
