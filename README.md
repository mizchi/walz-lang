# Walz

English | [日本語](README.ja.md)

Walz extends WebAssembly Text Format (WAT) to make higher-level code easier to write while preserving Wasm semantics. It keeps WAT's S-expression syntax and is designed around Wasm GC and the Component Model.

**Experimental:** The language specification is not stable. Syntax and semantics may change incompatibly.

[Open the Playground](https://mizchi.github.io/walz-lang/) to try Walz in your browser.

Install the CLI with Cargo (Rust 1.99 or later):

```sh
cargo install --git https://github.com/mizchi/walz-lang --locked --bin walz
```

## Language

- **Wasm GC and the Component Model:** GC-managed structs/arrays and explicit component interfaces through WIT. See [Component composition](docs/component-composition.md).
- **Higher-level syntax:** `@`-prefixed extensions such as `@let`, enums, `@match`, loops, named struct construction and explicitly captured closures.
- **Generics and monomorphization:** constrained generic functions/types, explicit type arguments and inference when unambiguous.
- **Effect checking:** declared effect bounds checked against operations and calls.
- **Hygienic macros:** expression macros with explicit binding scopes and type-checker queries.
- **Explicit ownership and borrowing:** explicit moves for owned values and scoped, non-escaping resource borrows. Shared linear memory uses restricted region/access contracts. See [ownership](docs/verification.md), [resource borrows](docs/wit-borrows.md) and [memory regions](docs/readonly-regions.md).

High-level data abstractions align with WASI 0.3's `option`, `result`, `future` and `stream`, to ease interoperation through WIT. These types are explicitly imported from `walz:core`, which provides built-in data types and portable operations. OS services and I/O come from explicit host imports. See [runtime support](docs/runtime.md).

Compiler-bundled libraries use location-independent names such as `walz:simd/bitmap` and `walz:flatbuffers/reader`. Local modules use `./` or `../` paths. Third-party package resolution is not defined yet. See [static modules](docs/static-modules.md).

The compiler produces Core Wasm, Core Wasm + JSPI, and WebAssembly components. CLI, LSP, Vite ESM integration and a TS7 Content Mapper are available.

Walz S-expressions are the default source and printed form. `walz print file.walz` prints Walz; `walz print --format watz file.walz` selects an optional [Watz view](docs/review-syntax.md) for human review.

## Try it

```sh
walz new app
cd app
walz run                    # 42
walz build                  # target/main.wasm
walz test
walz bench --list
walz bench --samples 10
```

From a checkout, install with `cargo install --path . --locked --bin walz`. The generator works offline and includes source, tests, a benchmark, bilingual references, and a portable [Walz skill](docs/agent-skills.md). Tests require Wasmtime with Wasm GC support; benchmarks require Node.js 24 or later. Laws, race-free contracts, and verified execution also use Lean. See the [CLI guide](docs/cli.md) and [Getting started](docs/getting-started.md).

Run `just playground` locally (requires wasm-pack). See the [Playground guide](docs/playground.md) for building and compiler selection.

## Implemented examples

- [FlatBuffers encoder/decoder](walz/flatbuffers/README.md)
- [JSON values and parser](docs/json-values.md)
- [Table processing](docs/table.md)
- [Dictionary-encoded columns](docs/dictionary-column.md)
- [SIMD bitmaps and numeric columns](docs/simd-collections.md)
- [Succinct indexes](docs/succinct.md)
- [Workflow planner](examples/apps/workflow/README.md)
- [Compiler written in Walz](docs/selfhost.md)

## Documentation

Start with the installation guide, then the language guide. The feature list records both implemented behavior and its limits.
The Rust compiler remains the main implementation; the experimental self-hosted Core compiler has a [smaller supported subset](docs/selfhost-parity.md#current-status).
Maintained guides are in English. README files, the cheat sheet, and specification also have Japanese editions. Frozen historical evaluations keep their original language.

| Read about | Documentation |
| --- | --- |
| Install, run, test, and benchmark a first project | [Getting started](docs/getting-started.md) · [CLI](docs/cli.md) |
| Learn the language through executable examples | [Language guide](docs/language-guide.md) |
| See features, supported boundaries, and limitations | [Feature list](docs/features.md) |
| Find a guide for a particular topic | [Documentation index](docs/README.md) |
| Look up syntax and contracts | [Cheat sheet](CHEATSHEET.md) / [日本語](CHEATSHEET.ja.md) · [Specification](SPEC.md) / [日本語](SPEC.ja.md) · [Core API](docs/stdlib-api.md) |
| Use Walz from JavaScript and TypeScript | [Vite ESM](docs/vite.md) · [TS7 Content Mapper](docs/content-mapper.md) |
| Read and write Walz with a coding agent | [Portable skill and CLI examples](docs/agent-skills.md) |
| Check self-hosting progress and remaining gaps | [Current status](docs/selfhost-parity.md#current-status) · [Core resource compilation](docs/selfhost-resource-codegen.md) |
| Change the compiler or runtime | [Development](docs/development.md) · [Architecture](docs/architecture.md) |

See the [example catalog](examples/catalog.json), [initial sample assessment](ASSESSMENT.md), and [current limitations and TODO](TODO.md).
The move from the original Wasmtime prototype and the former name, gcwat, are documented in [MIGRATION.md](MIGRATION.md).

## License

[Apache License 2.0](LICENSE).
