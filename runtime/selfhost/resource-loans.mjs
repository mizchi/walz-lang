// Core/GC bridge for the independent loan checker. No JS lifetime semantics.
export async function openResourceLoans(binary){
 const module=await WebAssembly.compile(binary);
 if(WebAssembly.Module.imports(module).length)throw new Error('loan checker must not import a host');
 const {exports:e}=await WebAssembly.instantiate(module);
 return (events,outputs)=>{
  const b=e['events-new']();
  for(const {op,a,b:value,c,start,end}of events)e['events-push'](b,op,a,value,c,start,end);
  let output;
  if(outputs===undefined)output=e.certify(b);
  else{
   const out=e['outputs-new']();
   for(const {owner,identity}of outputs)e['outputs-push'](out,owner,identity);
   output=e['certify-outputs'](b,out);
  }
  return e['output-ok'](output)?{tag:'ok',val:e['output-value'](output)}:
   {tag:'err',val:{event:e['output-error'](output,0),reason:e['output-error'](output,1)}};
 };
}
