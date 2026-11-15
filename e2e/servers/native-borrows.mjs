import {createFixtureServer} from '../support/server.mjs';
import {testPort} from '../support/environment.mjs';
import {mkdir,mkdtemp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {buildNative} from '../../runtime/build-native.mjs';
import {buildCanonicalBorrows} from '../../runtime/testing/canonical-borrows.mjs';
await mkdir('target',{recursive:true});
const directory=await mkdtemp(resolve('target/native-borrow-browser-'));
await buildNative('tests/component-fixtures/native-borrows.walz','tests/component-fixtures/native-borrows.wit',join(directory,'walz'),
  {bindings:'tests/component-fixtures/native-borrows.json'});
await buildCanonicalBorrows(join(directory,'canonical'));
createFixtureServer({root:directory, title:'Native borrow checks'})
  .listen(testPort('WALZ_NATIVE_BORROW_PORT', 41758), '127.0.0.1', () => console.log(`Native borrow fixtures: ${directory}`));
