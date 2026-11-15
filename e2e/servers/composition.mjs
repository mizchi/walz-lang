import {createFixtureServer} from '../support/server.mjs';
import {testPort} from '../support/environment.mjs';
import {resolve} from 'node:path';
import {build} from '../../runtime/build.mjs';
import {buildWasmUse} from '../../runtime/testing/wasm-use.mjs';
const root=resolve(process.env.WALZ_COMPOSITION_TEST_ROOT ?? 'target/composition-browser');
await build('examples/components/main.walz',root);
await build('examples/components/resources.walz',resolve(root,'resources'));
await build('examples/components/generics.walz',resolve(root,'generics'));
await build('examples/components/type-queries.walz',resolve(root,'queries'));
await build('examples/components/typed-constructors.walz',resolve(root,'typed-constructors'));
await build('tests/component-fixtures/composition-nominal-resources.walz',resolve(root,'nominal-resources'));
await build('tests/component-fixtures/composition-private-resources.walz',resolve(root,'private-resources'));
await buildWasmUse(resolve(root,'component/wasm-use'));
createFixtureServer({root, title:'Component composition checks'})
  .listen(testPort('WALZ_COMPOSITION_TEST_PORT', 41742), '127.0.0.1');
