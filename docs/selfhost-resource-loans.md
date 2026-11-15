# Bootstrap resource loan contracts

The self-hosting parts now include an independent, bounded resource-loan trace
checker in [`resource-loans.walz`](../walz/checker/resource-loans.walz).
It checks resource authority, nominal type identity, received borrows, nested
reborrows and completion ordering. It runs without compiler/host imports.

This is a library building block. Ordinary `compileProject` still rejects
resource declarations, `@using`, borrowed carriers and owned host imports.
The [source extractor](selfhost-resource-source.md) checks bounded paths against
caller-supplied typed policies, and a separate
[resource compiler](selfhost-resource-codegen.md) now emits synchronous Core handle
calls and destructor cleanup after those checks. WIT/Component adapter generation
and executable async cancellation remain pending. A certificate for a supplied
trace does not establish that an arbitrary program follows that trace.

## Contract

A successful `certify` trace consumes every owner and resolves every started
call. `certify-outputs` instead transfers an explicitly declared set of owners
to the caller, requiring this to be the exact set left at finish. It still
requires every started call to have resolved; a still-lent owner cannot escape
as a return value.
Suspension and cancellation requests preserve loans. Dropping a received borrow
permits the callee to return, but the owner remains lent until the caller observes
resolution. A normal return can race a cancellation request. Confirmed cancellation
requires a preceding request in this bounded protocol.

Borrows are shared, not exclusive. Multiple borrows may refer to the same owner.
A reborrow pins its parent borrow until the child call resolves; the parent cannot
be dropped sooner. Every borrow use checks its resource type and receiving call.
An owner cannot move or drop while any of its loans remain unresolved.

The input record is `resource-loan-event {op, a, b, c, start, end}`. All fields are
i32. Unused operands must be zero. `start/end` are validated UTF-8 byte offsets
within one source's 1 MiB range; errors identify the original event index.

| op | Operation | a | b | c |
| --- | --- | --- | --- | --- |
| 0 | Create owner | owner ID | canonical resource type | 0 |
| 1 | Move owner | source owner | fresh destination owner | expected resource type |
| 2 | Drop owner | owner ID | expected resource type | 0 |
| 3 | Start call | call ID | 0 | 0 |
| 4 | Lend owner | fresh loan ID | owner ID | receiving call |
| 5 | Use borrow | loan ID | expected resource type | receiving call |
| 6 | Drop received borrow | loan ID | receiving call | 0 |
| 7 | Suspend or wait | call ID | 0 | 0 |
| 8 | Request cancellation | call ID | 0 | 0 |
| 9 | Return normally | call ID | 0 | 0 |
| 10 | Confirm cancellation | call ID | 0 | 0 |
| 11 | Observe resolution | call ID | 0 | 0 |
| 12 | Finish trace | 0 | 0 | 0 |
| 13 | Reborrow | fresh loan ID | parent loan ID | receiving call |
| 14 | Complete exceptionally | call ID | 0 | 0 |

Call IDs identify individual outstanding calls, including queued calls; they are
not OS threads. Owner/loan/call IDs are logical lifetime identities and are never
reused within one trace. A future adapter must distinguish generations if its
physical handle table reuses entries. Type IDs must name canonical resource
identities: names and unrelated component table indices are not sufficient.
WIT alias/connection resolution remains the producer's responsibility.

For example, this operation sequence closes an owner only after completion:

```text
create(owner=0, type=7)
start(call=0)
lend(loan=0, owner=0, call=0)
suspend(call=0)
request-cancel(call=0)
suspend(call=0)                  # cancellation acknowledgement is delayed
borrow-drop(loan=0, call=0)
confirm-cancel(call=0)
resolve(call=0)
owner-drop(owner=0, type=7)
finish
```

Moving `owner-drop` before `resolve` is rejected, even after `borrow-drop` or
`confirm-cancel`. Returning or confirming cancellation with a received borrow
still live is also rejected.

Exceptional completion uses the same received-borrow retirement requirement as
normal return. It is a distinct call phase; a second return/cancel/completion is
invalid. Loans remain unresolved until the caller observes resolution. A thrown
completion may race a cancellation request. The kernel does not choose source
catch targets or equate an exception with confirmed cancellation.

## Checked API and limits

`resource-loans.certify(events)` returns an opaque `resource-loan-proof` or
`resource-loan-error {event, reason}`. Only successful validation constructs the
proof. `resource-loans.certify-outputs(events, outputs)` adds a list of immutable
`resource-loan-output {owner, identity}` records. Owner/type bounds are unchanged,
at most 256 outputs are permitted, and duplicate output owners are rejected.
The original API is equivalent to an empty output list.
`resource-loans.length(proof)` exposes its event count. Inputs are immutable
records. Mutable owner/loan/call tables are private and are not retained by the
proof; the proof retains the immutable events and declared outputs intentionally.

The Lean JSON runner preserves v1 event arrays and also accepts
`{version: 2, events: [...], outputs: [{owner: 0, identity: 7}]}`. The producer,
mutable-table checker and association-list model share this explicit output
contract. Missing/consumed outputs, wrong types and undeclared live owners fail
without treating a return as a destructor call.

Reasons are unavailable=1, duplicate identity=2, still lent=3, live received
borrow=4, invalid call phase=5, malformed=6, work/input budget=7, nominal type
mismatch=8 and unfinished authority=9. `event=-1` identifies an invalid input
length. Exactly one finish must occur, at the end.

Limits are 4,096 owner IDs, loan IDs and resource types, 1,024 calls, 32,768
events and 1,048,576 work. Scans of loan history and final table scans consume
work as well as event visits. Large valid protocols can be conservatively
rejected by the work limit. No compiler source/IR limit was raised.

## Validation and scope

The executable Lean model is [`ResourceLoans.lean`](../proof/ResourceLoans.lean).
It uses association lists rather than the Walz implementation's mutable tables.
Positive sanity cases and invalid-return/leak witnesses are checked when Lean
loads the file. Node compares 710 v1 traces and 2,857 v2 output contracts on both
Core＋JSPI and Component against the model, including malformed inputs and single-step
perturbations of four protocol states. Separate tests cover event/work limits
and verify zero public arena/ABI allocations after success or rejection.
Additional model checks cover reordered output sets and missing owners at the
two-owner and 256-owner boundaries.
Another 11 v21 traces cover exceptional completion, outstanding borrows,
resolution ordering and races with cancellation requests.

Eight mapped traces also agree with the existing standard Canonical ABI fixture:
normal return, invalid return, yield, owner drop while lent, valid/invalid
cancellation, and delayed cancellation acknowledgement. That fixture is
independent of Walz's source checker and retains its Wasmtime attribution.
Chromium repeats all model answers on both transports. The stage gate
self-compiles the Core/GC test bridge using the seed and both compiler stages,
compares emitted bytes, and replays every trace including error index/reason.

These are executable-model/differential and finite execution checks, not a new
universal soundness or liveness theorem. The model is a deliberately bounded
protocol subset, not a replacement for the complete Canonical ABI specification.
It does not prove source borrow non-escape, function/control-flow coverage,
full exception cleanup, destructor behavior, cancellation progress, canonical buffer
retirement or host resource reachability. The source API covers only its
documented bounded subset; full coverage needs checked ABI integration.
The production Rust/native backend's separate
[WIT borrow suite](wit-borrows.md) remains in place.

```sh
just test-selfhost-resource-loans
just test-selfhost-stage
just test-selfhost-e2e
```

Stage schema `walz-selfhost-stages-v9` records `resourceLoans`,
`resourceOutputs` and `resourceExceptionLoans` separately from source-program acceptance. It captures the
loan-checker inputs, output declarations and all trace records. Earlier captures
retain their original source cases and measurements.

Schema v10 also uses this unchanged kernel to validate
[explicit host protocol templates](selfhost-resource-hosts.md) before relocating
them into source traces. The generated complete traces are compared with Lean;
this does not prove an arbitrary host implements its declared protocol.
