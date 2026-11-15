import {browserSuite, fixtureServer} from './shared.mjs';
import {testPort} from '../support/environment.mjs';
const port = testPort('WALZ_NATIVE_BORROW_PORT', 41758);
export default browserSuite('native-borrows', {
  use:{baseURL:`http://127.0.0.1:${port}`},
  webServer:fixtureServer('node e2e/servers/native-borrows.mjs', port, {timeout:120_000}),
});
