# Examples

Run the example gate used by the CI `examples` job:

```sh
just test-examples
```

It recursively discovers every `.walz` and `.watz` source in this directory,
including nested libraries, test modules and benchmark inputs. New files are
checked automatically. Validation uses the compiler's ordinary type, effect,
ownership and proof checks; benchmarks are checked without timing them.

[catalog.json](catalog.json) supplies the executable examples' expected results,
additional boundary inputs and intentional runtime failures. The gate compiles
these entries, validates their Wasm independently, and runs them in Wasmtime.
The catalog's negative probes must fail with their recorded diagnostic; an
unexpected success or unrelated failure fails the gate.
The gate also discovers and executes `examples/**/*.test.walz`, with a
30-second runtime timeout per test. These assertions supplement catalog results.

Some sources need their normal build context:

- `wasi-files/`: generate bindings from `filesystem.wit` and its explicit policy
  using in-memory source overlays. No generated file is written into the tree.
- `resources/`, `channels/` and `wit/`: use the checked-in host policies explicitly.
  WIT declarations alone do not grant host authority.
- `succinct/reader.walz`: use the parallel builder's fixed shared-memory import
  in an overlay; the serial API retains its private memory.
- `components/generic-echo.walz`: check the constructor diagnostic and verify
  that `components/generics.walz` loads and successfully instantiates it.

`benchmarks/stdlib-v1.walz` and `benchmarks/std-tune-v1.walz` are archived inputs
for historical measurements, not current-language examples. The gate lists them
explicitly and checks their maintained v2 replacements. Preserve the v1 inputs;
rerun historical measurements from saved Wasm as described in
[benchmarking](../docs/benchmarking.md).

This gate checks all maintained sources and executes the catalog cases. Programs
requiring JSPI, workers, filesystem hosts or a browser have additional execution
tests in the runtime/browser CI jobs. See [testing](../docs/testing.md) for those
commands. The fast `just samples` and `just probes` commands remain available
for the catalog's normal executions and expected compile failures respectively.

Add a runnable entry to the catalog with either `expected` or `runtime_error`,
and optional `checks` for exported functions. New standalone sources need no
manifest entry for recursive validation. A source requiring generated inputs or
trusted host contracts must have an explicit setup in
[examples_tree.rs](../tests/examples_tree.rs); do not suppress arbitrary errors.

The gate uses Rust 1.99+, Wasmtime and Lean; CI pins these in
[ci/tools.json](../ci/tools.json). It uses a release compiler because large
examples exercise costly region analysis in a debug build.
