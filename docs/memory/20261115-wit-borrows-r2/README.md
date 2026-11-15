# WIT resource borrow lifetime audit, v2

2026-11-15 JST, macOS arm64, Node v24.22.2 / V8 13.6.233.17-node.63,
Chromium 156.0.8078.4. The reference Component Model revision is
`dd1fefc0c618382359feca6f2c758a2b3ef21c36`; parsing uses 0.262.0 and JS
transpilation uses pinned jco 0.23.0. Release-gated features are not assumed
available in every host.

The [report](report.json) records source, fixture, lockfile and generated artifact
hashes. Complete copies remain in `target/wit-borrow-final-capture-v2`; browser
artifacts were built in a fresh `target/native-borrow-browser-*` directory.
The earlier [v1 capture](../20261115-wit-borrows-r1/README.md) remains unchanged.

## Findings

Borrowed JS parameters accumulated capture-table entries after completion and
close. Saving a Result.err exception could separately retain the borrowed
argument through its lazy stack. Each reproducer retained 12 closed objects.
In inferred composition, resource capture-map identity differs from the
component-specific handle-table index, so cleanup must follow the actual map
registration rather than pair tables by numeric suffix.

The compatibility transform now retires only call-created capture registrations
without live canonical handles, and materializes error stacks at the public
boundary. It preserves owners, active loans, resource destruction, error identity
and nominal resource identity. No borrow/lifetime syntax or ABI loan-counter
semantics were changed.

## Results

- Rust: 14 cases across native borrowing, native resources and resource checking.
  Borrow return/storage/capture is rejected; reuse after suspension is accepted.
  WIT ownership-mode and async-signature mismatches are rejected.
- Node: 6 focused adapter/native cases and 10 existing resource/async cases pass.
  Existing Core+JSPI and SDK Component cleanup checks also pass.
- Native Walz: 27 host resources close once, including queued calls and 12 saved
  Result.err errors. All tested closed objects collect while the instance stays
  alive. Live ABI allocations after the calls/errors: 0.
- Chromium: 33 host resources close once and collect, with the Component and
  12 error objects retained. Live ABI allocations: 0.
- Standard Component fixture: all eight loan modes pass under Node and Chromium.
  Valid return, yield/return, cancellation and delayed acknowledgement close
  the owner once. Invalid return/cancel or owner drop before loan resolution
  trap before owner destruction. Delayed acknowledgement is a real additional
  guest yield after cancellation delivery, not a JS Promise-rejection simulation.

See [static/native checks](static-and-native.log), [Node ABI checks](native-abi.log),
[baseline regressions](regressions.log), [Chromium](chromium-abi.log), and
[`just check test-docs test-skill`](checks.log). These are finite lifetime and
reachability checks, not a peak-heap benchmark or a proof of every host.
The [final documentation check](docs-final.log) includes this record.

The raw Component fixture is adapted from Wasmtime's pinned
`borrow-lend-async.wast`, with its license/attribution retained. It executes
independently of Walz source lowering. Walz's Lean consumption contract was
not changed; general borrow proofs and borrowed aggregate carriers remain
outside this suite. See [the contract and commands](../../wit-borrows.md).
