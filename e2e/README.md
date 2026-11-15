# Browser tests

Playwright specs, suite configurations and test-only servers live here. The root
`playwright.config.mjs` selects the runtime suite for `pnpm test:e2e` and
`pnpm exec playwright test`. Each dedicated configuration starts only its own
server. Existing `just` task names are unchanged.

```text
e2e/
  config/           suite configs and common Chromium/worker/server defaults
  support/          fixture HTTP server, repository paths, port validation and tests
  servers/          fixture builds and Vite dev/preview entry points
  runtime/          Core+JSPI/Component, libraries, shared memory and Workers
  composition/      Component composition
  selfhost/         compiler written in Walz
  native-borrows/   native WIT own/borrow and cancellation
  js-native/        direct GC / JS string ABI experiments
  playground/       browser editor and sample tour
  vite/             Vite dev, preview and reload
```

## Run a suite

Install Node.js 24+, pinned pnpm dependencies and Chromium. Runtime fixture
builds also require the compiler's Rust/Lean/WIT tools; see
[development setup](../docs/development.md).

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
just test-e2e-harness
just test-e2e
```

| Suite | Command | Direct configuration |
| --- | --- | --- |
| Runtime | `just test-e2e` | `e2e/config/runtime.config.mjs` |
| Component composition | `just test-composition-e2e` | `e2e/config/composition.config.mjs` |
| Self-hosted compiler | `just test-selfhost-e2e` | `e2e/config/selfhost.config.mjs` |
| Native resource borrows | `just test-native-borrows-e2e` | `e2e/config/native-borrows.config.mjs` |
| JS native experiment | `just test-js-native-e2e` | `e2e/config/js-native.config.mjs` |
| Playground | `just test-playground` | `e2e/config/playground.config.mjs` |
| Vite dev/preview | `just test-vite` | `e2e/config/vite.config.mjs` |

`just test-playground` builds the browser compiler first. After a build,
`pnpm test:playground` runs only its browser tests. The Playground development
server stays in `tools/serve-playground.mjs` because it also serves local users.
Standalone size and memory measurement programs stay with their recorded
workloads in `tools/` and `runtime/`; they are not Playwright test suites.

Select one scenario with the same configuration:

```sh
pnpm exec playwright test e2e/runtime/threads.spec.mjs
pnpm exec playwright test --config e2e/config/selfhost.config.mjs --grep 'resource programs'
pnpm exec playwright test --config e2e/config/vite.config.mjs --project dev
```

The `wasm-use` scenario runs in both runtime and composition configurations,
against their independently built fixtures. This deliberate overlap is preserved.

## Isolation and output

Configurations resolve fixture-server working directories against the repository,
independently of the directory containing the config file. Common fixture serving
sets COOP/COEP headers, serves Wasm/JS/JSON with explicit MIME types and confines
file access to the generated fixture root. Fixture builders remain suite-specific.
Playwright artifacts go to `test-results/<suite>/`.

| Suite | Port variable (default) | Fixture root variable (default) |
| --- | --- | --- |
| Runtime | `WALZ_RUNTIME_TEST_PORT` (41739) | `WALZ_RUNTIME_TEST_ROOT` (`target/browser-tests`) |
| Composition | `WALZ_COMPOSITION_TEST_PORT` (41742) | `WALZ_COMPOSITION_TEST_ROOT` (`target/composition-browser`) |
| Selfhost | `WALZ_SELFHOST_TEST_PORT` (41741) | `WALZ_SELFHOST_TEST_ROOT` (`target/selfhost-browser`) |
| Native borrows | `WALZ_NATIVE_BORROW_PORT` (41758) | Fresh `target/native-borrow-browser-*` directory |
| JS native | `WALZ_JS_NATIVE_TEST_PORT` (41741) | `WALZ_JS_NATIVE_TEST_ROOT` (`target/js-native-browser`) |
| Playground | `WALZ_PLAYGROUND_TEST_PORT` (41740) | `WALZ_PLAYGROUND_TEST_ROOT` (`target/playground`) |
| Vite | `WALZ_VITE_DEV_TEST_PORT` (41742), `WALZ_VITE_PREVIEW_TEST_PORT` (41743) | `WALZ_VITE_TEST_ROOT` (`target/vite-e2e`) |

Default ports are retained for existing workflows. Run suites sequentially or
supply distinct ports and fixture roots for concurrent runs. Servers refuse to
reuse an existing listener.

## Historical captures

The reorganization preserves every scenario: runtime 110, composition 9,
selfhost 24, native borrows 2, JS native 8, Playground 69 and Vite 4 listed cases.
The Vite preview reload case retains its existing skip. Current paths replace
`runtime/e2e`, `playground/tests`, `runtime/js-native-e2e` and `vite/e2e`.
Specialized root configs moved to `e2e/config/`; the default root entry remains.

Captured benchmark/evaluation sources, hashes and logs keep their original paths
and bytes. Use the current configuration paths when adapting an old rerun command;
new executions are new runs. Dictionary-column capture version 3 records its
browser-source path change and includes `e2e` in the source manifest. Older
version 2 captures remain unchanged. See [migration notes](../MIGRATION.md).
