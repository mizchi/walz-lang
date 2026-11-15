// File discovery only; the guest preflight authorizes source forms and paths.
import { readFile, readdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import {collectBundled} from './bundled.mjs';

export async function readBundled(path) {
  if (!/^walz:\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.walz$/.test(path)) return undefined;
  // A case-insensitive host filesystem must not introduce module-name aliases.
  bundledFiles??=readdir(new URL('../../walz/', import.meta.url), {recursive: true})
    .then(files=>new Set(files.filter(file=>file.endsWith('.walz')).map(file=>'walz:/'+file.replaceAll('\\','/'))));
  if (!(await bundledFiles).has(path)) return undefined;
  try {
    return await readFile(new URL('../../walz/' + path.slice(6), import.meta.url));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}
let bundledFiles;

export async function readProject(api, input) {
  const seen = new Set(), files = [];
  let error;
  async function visit(path) {
    if (seen.has(path) || error) return;
    if (files.length >= 64) {
      error = { tag: "err", val: { file: 0, code: 150, start: 0, end: 0 } };
      return;
    }
    const source = await readFile(path), index = files.length;
    seen.add(path);
    files.push({ path, source });
    const imports = api.imports(source);
    if (imports.tag === "err") {
      error = { tag: "err", val: { ...imports.val, file: index } };
      return;
    }
    for (const { path: specifier } of imports.val) {
      if (!specifier.startsWith("./") && !specifier.startsWith("../")) continue;
      await visit(resolve(dirname(path), specifier));
    }
  }
  await visit(resolve(input));
  return error ? {files, error} : collectBundled(api, files, readBundled);
}
