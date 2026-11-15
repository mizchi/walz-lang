import {browserSuite, fixtureServer} from './shared.mjs';
import {testPort} from '../support/environment.mjs';
const port = testPort('WALZ_RUNTIME_TEST_PORT', 41739);
export default browserSuite('runtime', {
  use:{baseURL:`http://127.0.0.1:${port}`},
  webServer:fixtureServer('node e2e/servers/runtime.mjs', port, {timeout:600_000}),
});
