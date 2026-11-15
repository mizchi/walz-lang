import {defineConfig} from '@playwright/test';
import {resolve} from 'node:path';
import {repositoryRoot} from '../support/environment.mjs';

export function browserSuite(name, {use, ...options}) {
  return defineConfig({
    testDir:resolve(repositoryRoot, 'e2e'),
    testMatch:`${name}/**/*.spec.mjs`,
    outputDir:resolve(repositoryRoot, 'test-results', name),
    workers:1,
    timeout:60_000,
    ...options,
    use:{browserName:'chromium', headless:true, ...use},
  });
}

export function fixtureServer(command, port, options = {}) {
  return {
    command, cwd:repositoryRoot, url:`http://127.0.0.1:${port}`,
    timeout:180_000, reuseExistingServer:false, ...options,
  };
}
