import {browserSuite, fixtureServer} from './shared.mjs';
import {testPort} from '../support/environment.mjs';
const dev = testPort('WALZ_VITE_DEV_TEST_PORT', 41742);
const preview = testPort('WALZ_VITE_PREVIEW_TEST_PORT', 41743);
export default browserSuite('vite', {
  timeout:30_000,
  expect:{timeout:15_000},
  projects:[
    {name:'dev', use:{baseURL:`http://127.0.0.1:${dev}/walz-vite/`}},
    {name:'preview', use:{baseURL:`http://127.0.0.1:${preview}/walz-vite/`}},
  ],
  webServer:[
    fixtureServer(`node e2e/servers/vite.mjs dev ${dev}`, dev, {url:`http://127.0.0.1:${dev}/walz-vite/`, timeout:60_000}),
    fixtureServer(`node e2e/servers/vite.mjs preview ${preview}`, preview, {url:`http://127.0.0.1:${preview}/walz-vite/`, timeout:60_000}),
  ],
});
