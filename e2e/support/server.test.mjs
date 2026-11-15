import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createFixtureServer} from './server.mjs';

test('fixture server serves isolated browser assets and confines file access', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'walz-browser-server-'));
  const root = join(directory, 'fixtures');
  await mkdir(root);
  await writeFile(join(directory, 'outside.txt'), 'private sibling');
  await writeFile(join(root, 'module.wasm'), Uint8Array.of(0, 97, 115, 109));
  await writeFile(join(root, '日本語.mjs'), 'export const answer = 42;');
  await writeFile(join(root, 'entry.json'), '{"answer":42}');
  const server = createFixtureServer({root, title:'Browser fixtures', htmlPaths:['/', '/core/', '/component/']});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const path of ['/', '/core/', '/component/']) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /text\/html/);
      assert.match(await response.text(), /Browser fixtures/);
    }
    const wasm = await fetch(origin + '/module.wasm');
    assert.equal(wasm.headers.get('content-type'), 'application/wasm');
    assert.equal(wasm.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(wasm.headers.get('cross-origin-embedder-policy'), 'require-corp');
    assert.deepEqual(new Uint8Array(await wasm.arrayBuffer()), Uint8Array.of(0, 97, 115, 109));
    const module = await fetch(origin + '/' + encodeURIComponent('日本語.mjs'));
    assert.match(module.headers.get('content-type'), /text\/javascript/);
    assert.equal(await module.text(), 'export const answer = 42;');
    const json = await fetch(origin + '/entry.json');
    assert.equal(json.headers.get('content-type'), 'application/json');
    assert.deepEqual(await json.json(), {answer:42});
    assert.equal((await fetch(origin + '/missing.mjs')).status, 404);
    const escaped = await fetch(origin + '/%2e%2e%2foutside.txt');
    assert.equal(escaped.status, 403);
    assert(!String(await escaped.text()).includes('private sibling'));
    assert.equal((await fetch(origin + '/%E0%A4%A')).status, 400);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(directory, {recursive:true, force:true});
  }
});
