// Standard Component/WAT oracle, independent of Walz's source borrow checker.
import {execFile as callback} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {transpileNative} from '../build-native.mjs';
const execFile=promisify(callback);

export async function buildCanonicalBorrows(directory){
  directory=resolve(directory);await mkdir(directory,{recursive:true});
  const binary=join(directory,'contract.wasm');
  await execFile('cargo',['run','--locked','--quiet','--example','selfhost-reference','--',
    'tests/component-fixtures/canonical-borrows.wat',binary]);
  return transpileNative(await readFile(binary),directory);
}
