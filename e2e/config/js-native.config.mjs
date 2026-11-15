import {browserSuite, fixtureServer} from './shared.mjs';
import {testPort} from '../support/environment.mjs';
const port = testPort('WALZ_JS_NATIVE_TEST_PORT', 41741);
export default browserSuite('js-native', {
  use:{baseURL:`http://127.0.0.1:${port}`},
  webServer:fixtureServer('node e2e/servers/js-native.mjs', port),
});
