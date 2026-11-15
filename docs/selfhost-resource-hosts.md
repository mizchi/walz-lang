# Explicit host lifetime protocols

The bootstrap [resource source checker](selfhost-resource-source.md) can analyze
supplied, non-trapping host outcomes without adding source syntax. The new APIs
are `resource-source.check-hosts(source, policies, contracts)` and
`resource-project.check-hosts(files, policies, contracts)`. They return the same
opaque checked value and report as the original APIs.

This API is a check-only building block. The separate
[synchronous Core compiler](selfhost-resource-codegen.md) generates Core handle
calls with conservative host exception contracts and scoped cleanup. This host
protocol API does not generate or execute a WIT adapter, infer cancellation behavior from an `async` signature, or prove that an
arbitrary host follows its supplied contract. The trusted embedding must supply
an exhaustive description of the non-trapping outcomes it wants checked.
Unlisted ports keep the original normal-continuation assumption.

## Data contract

`resource-host-contract` contains `module: bytes`, `name: bytes`, `abi: i32`, and
`paths: list<resource-host-path>`. The names select an exact validated binding
port, independently of source aliases. Selected static libraries retain this
association. A host path has `kind: i32` and immutable
`events: list<resource-loan-event>`.

| ABI | Supported path kinds |
| --- | --- |
| 0: Core boundary | 0 normal; 1 recoverable, unknown Core exception |
| 1: native Component cancellation policy | 0 normal; 2 propagated cancellation of the active source evaluation |

Kind 1 is not a WIT `result.err`: a Result error is an ordinary return value.
Kind 2 is not Promise rejection or Worker termination. The supplied adapter must
implement the described propagation policy; WIT alone does not imply it.
Synchronous factories may receive ABI 0 normal/exception templates; an owner is
created only on normal completion. ABI 1 factory overrides and all destructor
overrides remain closed. Other calls cover unit/i32/i64 scalar signatures and
a first borrowed-resource parameter.
Owned host parameters and aggregate/endpoint payloads remain closed.

Each path describes one started call, after parameter transfer, with relative
call/loan ID zero. All event operands and `start/end` must be zero. Accepted
operations are suspend 7, request cancellation 8, drop received borrow 6,
return 9, confirm cancellation 10, observe resolution 11, and complete
exceptionally 14. Kind 0 must complete with 9, kind 1 with 14, and kind 2 with
10. Every path must end with resolution 11. A synchronous binding cannot contain
suspension or cancellation operations.

For a borrowed call, typical operation lists are:

```text
normal:              7, 6, 9, 11
Core exception:      7, 6, 14, 11
delayed cancel:      7, 8, 7, 6, 10, 11
return races cancel: 7, 8, 6, 9, 11
```

For scalar-only calls, omit borrow-drop 6. The checker supplies a symbolic
owner/call/borrow prefix and a final owner-drop/finish suffix, then invokes the
independent [loan kernel](selfhost-resource-loans.md). Missing borrow retirement,
premature completion and missing resolution therefore fail the same contract
as ordinary source-generated traces. Templates cannot create/move/drop owners,
introduce other calls or loans, or supply source positions.

Only successful validation constructs the opaque `resource-hosts` plan. It
binds templates to the original validated policy records, so repeated lookups
compare nominal binding references rather than repeatedly scanning long names.

## Source behavior

Every listed path is instantiated at every matching call. Logical call/loan IDs
are relocated, and events receive the original call site's file and byte range.
Normal results keep their declared static type. A Core exception matches
`catch_all`, but cannot be assumed to match a particular source tag.

The propagated-cancellation branch requests cancellation of all active logical
source calls and using scopes. Each scope drops its received borrow only after
its children resolve, confirms its own cancellation, and observes resolution.
Using owners are then closed from the innermost scope outward. Native source
catches do not intercept this branch. Ordinary lexical owners and uncommitted
owned arguments are not silently destroyed: leaving them live is rejected.
Parallel children and arbitrary scheduler interleavings are not modeled here.

A request that races a normal return stays a normal path. It does not cancel
the caller's scopes. This distinguishes a cancellation request from confirmed
propagation. Suspending/cancelling paths retain the existing `host`/`suspends`
effect requirements. Recoverable Core exceptions exceed the current bounded
effect vocabulary even when locally caught.

Reports add `completion`: 0 normal, 1 explicit source tag, 2 unknown Core
exception, 3 propagated cancellation. `exception` remains the local tag index
only for completion 1, and is otherwise -1. Abrupt paths return no owners.
The existing restrictions on entirely unreachable continuations and non-final
throwing arguments still apply.

## Native boundary and limits

The pinned Component Model distinguishes cancellation requests from resolution,
and requires received borrows to be dropped before return or confirmed
cancellation. This suite follows the
[borrow/cancellation rules](https://github.com/WebAssembly/component-model/blob/dd1fefc0c618382359feca6f2c758a2b3ef21c36/design/mvp/Concurrency.md#borrows).
A Component trap locks down the containing store; this checker never converts
it into a recoverable completion or promises destructor execution after it.
See the [Canonical ABI](https://github.com/WebAssembly/component-model/blob/dd1fefc0c618382359feca6f2c758a2b3ef21c36/design/mvp/CanonicalABI.md).

Cancellation before a call starts, post-return finalization, canonical buffer
retirement, Future/Stream payloads, full WIT validation and executable adapter
generation remain separate work. Resolution of a loan is not permission to
free unrelated in-flight ABI buffers. The checker transports' own ABI cleanup
tests do not establish cleanup of a modeled host program.

Limits are 256 contracts, eight paths per port, 32 events per path, 65,536 bytes
per module/member name, and 1 MiB total name bytes. Existing source, path and
loan-kernel limits are unchanged. Invalid descriptors use 228, limits use 150,
and source ownership/effect errors retain their original codes and positions.
Source annotations cannot grant these host contracts. The existing BindingPolicy
adapter does not infer them from suspension metadata.

## Checks

The v22 corpus has 13 accepted host sources, 27 rejected sources/descriptors,
and two selected-module projects. Eight mapped templates also agree with the
existing standard Component fixture's return/yield/cancel/drop behavior,
including traps before destruction and delayed cancellation acknowledgement.
Node checks both compiler transports, Lean checks the generated complete traces,
and Chromium repeats the host corpus with zero live checker ABI allocations.
Stage schema v10 captures the inputs and compares complete reports/diagnostics
and emitted checker bytes across the seed and both self-compiled stages.
These are finite checks, not a universal source/adapter refinement theorem.

```sh
just test-selfhost-resource-source
just test-selfhost-resource-loans
just test-selfhost-stage
just test-selfhost-e2e
```
