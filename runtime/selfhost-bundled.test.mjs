import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readProject, readBundled} from './selfhost/files.mjs';
import {bundledPath, collectBundled} from './selfhost/bundled.mjs';

test('bundled virtual names are exact and relative dependencies stay inside the bundle', () => {
  assert.equal(bundledPath('walz:simd/bitmap'), 'walz:/simd/bitmap.walz');
  assert.equal(bundledPath('../core/bytes.walz', 'walz:/parser/number.walz'), 'walz:/core/bytes.walz');
  for (const name of ['walz:core', 'vendor:parser/ascii', 'walz:/parser/ascii', 'walz:parser/../parser/ascii', 'walz:parser/ascii.walz', 'walz:parser//ascii'])
    assert.equal(bundledPath(name), undefined, name);
});

test('the Node provider uses exact catalogue names on every filesystem', async () => {
  assert.ok(await readBundled('walz:/parser/ascii.walz'));
  assert.equal(await readBundled('walz:/Parser/Ascii.walz'), undefined);
  assert.equal(await readBundled('walz:/missing.walz'), undefined);
});

for (const backend of ['core', 'component']) test(`${backend}: selfhost checks and executes bundled modules without rewriting user source`, {timeout: 240000}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'walz-bundled-'));
  try {
    await (await import(backend === 'core' ? './build-core.mjs' : './build.mjs')).build('examples/selfhost/portable.walz', join(directory, 'compiler'));
    const value = await (await import(pathToFileURL(join(directory, 'compiler/index.js')))).instantiate();
    const {api} = value;
    const source = '(module (@use "walz:parser/number" (func $number.i32)) (func $f (export "f") (result i32) (@match (call $number.i32 (@string.bytes "42")) (@case none () -1) (@case some ($n) $n))))';
    const path = join(directory, 'main.walz');
    await writeFile(path, source);
    const project = await readProject(api, path);
    assert.equal(project.error, undefined);
    assert.ok(project.files.some(f => f.path === 'walz:/parser/number.walz'));
    assert.ok(project.files.some(f => f.path === 'walz:/parser/ascii.walz'));
    assert.equal(new TextDecoder().decode(project.files[0].source), source);
    assert.equal(api.checkProject(project.files).tag, 'ok');
    const result = api.compileProject(project.files);
    assert.equal(result.tag, 'ok', JSON.stringify(result.tag === 'err' ? result.val : null));
    assert.ok(WebAssembly.validate(result.val));
    assert.equal((await WebAssembly.instantiate(result.val)).instance.exports.f(), 42);
    // A missing source never becomes a successful or silently ignored import.
    const missing = await collectBundled(api, [{path: 'main.walz', source: new TextEncoder().encode(source.replace('walz:parser/number', 'walz:missing'))}], readBundled);
    assert.equal(api.checkProject(missing.files).tag, 'err');
    for (const invalid of ['walz:/parser/number', 'walz:parser/../parser/number', 'walz:parser/number.walz', 'vendor:parser/number']) {
      const input = [{path: 'main.walz', source: new TextEncoder().encode(source.replace('walz:parser/number', invalid))}];
      assert.equal(api.checkProject(input).tag, 'err', invalid);
    }
    await value.__dispose?.();
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});
