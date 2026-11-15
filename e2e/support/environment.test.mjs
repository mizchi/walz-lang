import test from 'node:test';
import assert from 'node:assert/strict';
import {isAbsolute} from 'node:path';
import {repositoryRoot, testPort} from './environment.mjs';

test('browser suites use validated explicit ports without changing process state', () => {
  const env = {WALZ_RUNTIME_TEST_PORT:'41880'};
  assert.equal(testPort('WALZ_RUNTIME_TEST_PORT', 41739, env), 41880);
  assert.equal(testPort('WALZ_RUNTIME_TEST_PORT', 41739, {}), 41739);
  for (const value of ['', '0', '65536', '1.5', 'port'])
    assert.throws(() => testPort('WALZ_RUNTIME_TEST_PORT', 41739, {WALZ_RUNTIME_TEST_PORT:value}), /WALZ_RUNTIME_TEST_PORT/);
  assert.deepEqual(env, {WALZ_RUNTIME_TEST_PORT:'41880'});
  assert(isAbsolute(repositoryRoot));
});
