import {browserSuite, fixtureServer} from './shared.mjs';
import {testPort} from '../support/environment.mjs';
const port = testPort('WALZ_COMPOSITION_TEST_PORT', 41742);
export default browserSuite('composition', {
  // The binary-import scenario also runs against the general runtime server.
  testMatch:['composition/**/*.spec.mjs', 'runtime/wasm-use.spec.mjs'],
  use:{baseURL:`http://127.0.0.1:${port}`},
  webServer:fixtureServer('node e2e/servers/composition.mjs', port),
});
