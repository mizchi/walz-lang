// Pure discovery of compiler-owned virtual modules. The provider supplies only
// the compiler's bundled sources; this is not a third-party package resolver.
export function bundledPath(specifier, from = '') {
  if (specifier === 'walz:core') return undefined;
  if (specifier.startsWith('walz:')) {
    const name = specifier.slice(5);
    if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(name)) return undefined;
    return `walz:/${name}.walz`;
  }
  if (from.startsWith('walz:/') && (specifier.startsWith('./') || specifier.startsWith('../'))) {
    const path = new URL(specifier, from).href;
    if (/^walz:\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.walz$/.test(path)) return path;
  }
}

export async function collectBundled(api, input, readBundled) {
  const files = [...input], seen = new Set(files.map(file => file.path));
  for (let index = 0; index < files.length; index++) {
    const file = files[index], imports = api.imports(file.source);
    if (imports.tag === 'err') return {files, error: {tag: 'err', val: {...imports.val, file: index}}};
    for (const {path: specifier} of imports.val) {
      const path = bundledPath(specifier, file.path);
      if (!path || seen.has(path)) continue;
      const source = await readBundled(path);
      if (source === undefined) continue; // The guest reports an unresolved module.
      if (files.length >= 64) return {files, error: {tag: 'err', val: {file: index, code: 150, start: 0, end: 0}}};
      seen.add(path);
      files.push({path, source});
    }
  }
  return {files};
}
