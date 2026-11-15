// Core/GC bridge. All parsing, typing, effect checks and extraction stay in Wasm.
export async function openResourceSource(binary){
 const module=await WebAssembly.compile(binary);
 if(WebAssembly.Module.imports(module).length)throw new Error('resource checker must not import a host');
 const {exports:e}=await WebAssembly.instantiate(module),encoder=new TextEncoder();
 const lower=value=>{const bytes=typeof value==='string'?encoder.encode(value):value,b=e['buffer-new'](bytes.length);for(const n of bytes)e['buffer-push'](b,n);return e['buffer-finish'](b);};
 const lift=b=>Uint8Array.from({length:e['bytes-len'](b)},(_,i)=>e['bytes-at'](b,i));
 const check=(source,policies,project=false,contracts)=>{
  const p=e['policies-new']();
  for(const row of policies){const m=e['modes-new']();for(const v of row.params)e['modes-push'](m,v);e['policies-push'](p,lower(row.module),lower(row.name),lower(row.identity),row.operation,m,row.result,row.suspends);}
  let o,h;
  if(contracts!==undefined){
   h=e['hosts-new']();
   for(const row of contracts){const ps=e['host-paths-new']();for(const path of row.paths){const es=e['host-events-new']();for(const v of path.events)e['host-events-push'](es,v.op,v.a,v.b,v.c,v.start,v.end);e['host-paths-push'](ps,path.kind,es);}e['hosts-push'](h,lower(row.module),lower(row.name),row.abi,ps);}
  }
  if(project){
   const files=e['files-new']();
   for(const row of source)if(!e['files-push'](files,lower(row.path),lower(row.source)))throw new TypeError('project path must be UTF-8');
   o=contracts===undefined?e['check-project'](files,p):e['check-project-hosts'](files,p,h);
  }else o=contracts===undefined?e.check(lower(source),p):e['check-hosts'](lower(source),p,h);
  if(!e['output-ok'](o))return {tag:'err',val:Object.fromEntries(['file','code','start','end'].map(k=>[k,e['error-'+k](o)]))};
  return {tag:'ok',val:{functions:e.functions(o),paths:Array.from({length:e['path-count'](o)},(_,i)=>({
   function:lift(e['path-name'](o,i)),
   exception:e['path-exception'](o,i),
   completion:e['path-completion'](o,i),
   events:Array.from({length:e['event-count'](o,i)},(_,j)=>Object.fromEntries(['op','a','b','c','start','end'].map(k=>[k,e['event-'+k](o,i,j)]))),
   files:Array.from({length:e['event-count'](o,i)},(_,j)=>e['event-file'](o,i,j)),
   outputs:Array.from({length:e['output-count'](o,i)},(_,j)=>({owner:e['output-field'](o,i,j,0),identity:e['output-field'](o,i,j,1)})),
  }))}};
 };
 check.project=(files,policies)=>check(files,policies,true);
 check.hosts=(source,policies,contracts)=>check(source,policies,false,contracts);
 check.projectHosts=(files,policies,contracts)=>check(files,policies,true,contracts);
 return check;
}
