// The bridge copies only inputs/outputs. Proof, lowering, checking and emission run in Wasm.
export async function openResourceCompiler(binary) {
  const module = await WebAssembly.compile(binary);
  if (WebAssembly.Module.imports(module).length) throw new Error('resource compiler must not import a host');
  const {exports: e} = await WebAssembly.instantiate(module), encoder = new TextEncoder();
  const lower = value => {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value, b = e['buffer-new'](bytes.length);
    for (const n of bytes) e['buffer-push'](b, n);
    return e['buffer-finish'](b);
  };
  return (files, policies) => {
    const fs = e['files-new'](), ps = e['policies-new']();
    for (const row of files)
      if (!e['files-push'](fs, lower(row.path), lower(row.source))) throw new TypeError('project path must be UTF-8');
    for (const row of policies) {
      const modes = e['modes-new']();
      for (const v of row.params) e['modes-push'](modes, v);
      e['policies-push'](ps, lower(row.module), lower(row.name), lower(row.identity), row.operation, modes, row.result, row.suspends);
    }
    const output = e['compile-resource-project'](fs, ps);
    if (!e['output-ok'](output))
      return {tag:'err', val:Object.fromEntries(['file','code','start','end'].map(k => [k, e['error-'+k](output)]))};
    const b = e['output-bytes'](output);
    return {tag:'ok', val:Uint8Array.from({length:e['bytes-len'](b)}, (_, i) => e['bytes-at'](b, i))};
  };
}
