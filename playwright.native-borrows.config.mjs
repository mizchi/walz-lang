import {defineConfig} from '@playwright/test';
const port=Number(process.env.WALZ_NATIVE_BORROW_PORT??41758);
export default defineConfig({
  testDir:'runtime/e2e',testMatch:'native-borrows.spec.mjs',workers:1,timeout:60000,
  use:{baseURL:`http://127.0.0.1:${port}`,browserName:'chromium',headless:true},
  webServer:{command:'node runtime/serve-native-borrows.mjs',url:`http://127.0.0.1:${port}`,
    timeout:120000,reuseExistingServer:false,env:{WALZ_NATIVE_BORROW_PORT:String(port)}},
});
