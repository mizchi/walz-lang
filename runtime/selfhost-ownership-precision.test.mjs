import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ownershipPrecisionPrograms, ownershipPrecisionInvalid} from './selfhost-front/ownership-precision.mjs';
import {instrument} from './testing/memory.mjs';

for (const backend of ['core', 'component']) {
  test(`${backend}: numeric labels and typed rethrow contracts`, {timeout: 180000}, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'walz-own-precision-'));
    try {
      const {build} = await import(backend === 'core' ? './build-core.mjs' : './build.mjs');
      await build('examples/selfhost/portable.walz', dir);
      await instrument(dir, backend);
      let arena;
      const value = await (await import(pathToFileURL(join(dir, 'index.js')))).instantiate({
        instantiateCore: async (module, imports) => {
          const instance = await WebAssembly.instantiate(module, imports);
          if (instance.exports.live) arena = instance.exports;
          return instance;
        },
      });
      const compile = source => value.api.compileProject([
        {path: 'main.walz', source: new TextEncoder().encode(source)},
      ]);
      const clean = () => {
        assert.equal(arena.live(), 0);
        assert(Object.values(value.__memory()).every(count => count === 0));
      };
      for (const [name, source, expected] of ownershipPrecisionPrograms) {
        const result = compile(source);
        assert.equal(result.tag, 'ok', name + ' ' + JSON.stringify(result));
        assert(WebAssembly.validate(result.val), name);
        const {instance} = await WebAssembly.instantiate(result.val);
        if (expected === 'trap') assert.throws(() => instance.exports.f(), WebAssembly.RuntimeError, name);
        else assert.equal(instance.exports.f(), expected, name);
        clean();
      }
      for (const [name, source, code] of ownershipPrecisionInvalid) {
        const result = compile(source);
        assert.equal(result.tag, 'err', name);
        assert.equal(result.val.code, code, name + ' ' + JSON.stringify(result));
        clean();
      }
    } finally {
      await rm(dir, {recursive: true, force: true});
    }
  });
}
