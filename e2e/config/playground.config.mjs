import {browserSuite, fixtureServer} from './shared.mjs';
import {testPort} from '../support/environment.mjs';
const port = testPort('WALZ_PLAYGROUND_TEST_PORT', 41740);
const root = process.env.WALZ_PLAYGROUND_TEST_ROOT ?? 'target/playground';
export default browserSuite('playground', {
  timeout:30_000,
  expect:{timeout:15_000},
  use:{baseURL:`http://127.0.0.1:${port}`},
  webServer:fixtureServer('node tools/serve-playground.mjs', port, {
    timeout:60_000,
    env:{WALZ_PLAYGROUND_TEST_ROOT:root, WALZ_PLAYGROUND_TEST_PORT:String(port)},
  }),
});
