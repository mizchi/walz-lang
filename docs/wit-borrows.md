# WIT resource borrow lifetimes

Walz checks WIT resource ownership without adding general reference lifetimes.
The reference for this audit is the Component Model snapshot
[`dd1fefc`](https://github.com/WebAssembly/component-model/tree/dd1fefc0c618382359feca6f2c758a2b3ef21c36/design/mvp),
checked on 2026-11-15. Release-gated async ABI options remain experimental;
the tests record pinned parser/transpiler behavior.

## Contract

In WIT, a bare resource name denotes ownership transfer. `borrow<file>` lends
a handle for a call. Component text spells these `(own $file)` and
`(borrow $file)`. A borrow does not imply exclusive access or immutability.
See the [resource rules](https://github.com/WebAssembly/component-model/blob/dd1fefc0c618382359feca6f2c758a2b3ef21c36/design/mvp/Explainer.md).

| WIT | Walz | Rule |
| --- | --- | --- |
| `file` | `(@resource $File)`, explicit `@move` | Consume the owner on every reachable path. |
| `borrow<file>` | `$borrow<$File>` | Do not return, store, capture or throw the borrow. |
| `async func(f: borrow<file>)` | A suspending typed import/call | Suspension is allowed and does not end the borrow. |
| Aliased resource | Its defining nominal resource | Names and component table indices do not establish identity. |

Borrows can be passed repeatedly, including after suspension. They cannot
escape through a branch or GC field. Host policy suspension and ownership modes
must match WIT. Executable inputs are the
[source](../tests/component-fixtures/native-borrows.walz),
[WIT](../tests/component-fixtures/native-borrows.wit) and
[policy](../tests/component-fixtures/native-borrows.json).

The ABI counts outstanding lends on handles and received borrows on tasks.
A lent handle cannot be moved or dropped. Received borrows must be dropped
before `task.return` or `task.cancel`. Cancellation is cooperative: requesting
it can return `BLOCKED` while the callee continues. The caller regains its loan
when resolution is delivered, after return or confirmed cancellation.
Parameter consumption, result return and final task exit are distinct events.
See [borrows and cancellation](https://github.com/WebAssembly/component-model/blob/dd1fefc0c618382359feca6f2c758a2b3ef21c36/design/mvp/Concurrency.md#borrows)
and the [Canonical ABI](https://github.com/WebAssembly/component-model/blob/dd1fefc0c618382359feca6f2c758a2b3ef21c36/design/mvp/CanonicalABI.md).

## Reproduce the checks

The [2026-11-15 v2 capture](memory/20261115-wit-borrows-r2/README.md) records the
findings, source/artifact hashes and passing Node/Chromium results, including
zero live ABI allocations after completion and Result.err handling.

```sh
just test-native-borrows
just test-native-borrows-e2e
```

Rust checks non-escape, legal reuse across suspension, ownership mode and async
signature compatibility. Node and Chromium run these native Walz cases and a
standard Component fixture, independently of Walz's source borrow checker.
The fixture retains its Wasmtime source attribution and license.

| Mode | Behavior | Expected |
| --- | --- | --- |
| 0 | Drop borrow, then return | Owner closes once. |
| 1 | Return with a live borrow | Trap before owner destruction. |
| 2 | Yield, then drop borrow and return | Owner closes once. |
| 3 | Drop owner while lent | Trap before destruction. |
| 4 | Confirm cancellation with a live borrow | Trap before owner destruction. |
| 5 | Drop borrow, then confirm cancellation | Owner closes once. |
| 6 | Request cancellation and drop owner before acknowledgement | Trap before destruction. |
| 7 | Wait for delayed cancellation acknowledgement | Owner closes once. |

Modes 6/7 keep the borrow across an extra yield after cancellation is delivered.
They distinguish a cancellation request from a confirmed return of the loan.
The Walz cases also check queued calls, scoped ownership and saved `Result.err`
exceptions. Closed host objects must collect while the Component and exception
history remain live. Browser checks use a private server and fresh fixture directory.

## JS adapter cleanup

The audit found two retention paths in the pinned jco 0.23.0 output: borrowed
parameter capture registrations survived completion/close, and saved errors
could retain borrowed arguments through lazy stacks. Each path retained one
closed object per repeated call in its reproducer.

`nativeBorrowCaptures` adapts generated JS for native-world builds and inferred
Component composition. It retires only call-created JS registrations after no
canonical handle for that representation remains. Existing owners/live handles
prevent retirement. Resource aliases are matched to their actual capture map,
not guessed from a component's handle-table number. This neither calls resource
destructors nor changes canonical loan counters or completion rules.
Public error boundaries materialize stacks while preserving error identity and
nested cause data. Native JS gains no Walz runtime dependency.

## Scope

The self-hosting parts have a separate
[bounded resource-loan trace kernel](selfhost-resource-loans.md). It is checked
against mapped Canonical ABI witnesses. A separate
[source contract API](selfhost-resource-source.md) now extracts bounded normal
and explicit unit-tag exception paths. Its opt-in
[host protocol API](selfhost-resource-hosts.md) also checks supplied non-trapping
Core exception/cancellation paths. Full host behavior inference and executable
WIT/resource adapter generation remain unported.

This is a finite execution/retention regression suite. The existing Lean
ownership kernel checks consumption; borrow non-escape and ABI lowering remain
in the trusted compiler/runtime boundary.

WIT permits borrowed handles inside aggregate parameter types. Walz still
rejects borrowed GC storage and does not add borrowed list/record carriers or
general lifetime parameters. Future/Stream payloads remain restricted to shared
values. A GC view is not a WIT resource borrow, and borrowing alone does not
establish race freedom or exclusive access to backing data.

There is no new SDK-style cancellation API on the native JS wrapper. The matrix
invokes real Component `subtask.cancel` and `task.cancel` operations; Promise
rejection and Worker termination are not treated as that protocol. Native traps
follow VM instance/store lifetime. See [native worlds](native-worlds.md) and the
separate [SDK resource contract](resources.md).
