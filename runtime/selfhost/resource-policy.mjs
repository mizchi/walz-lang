// Host-side adaptation of existing typed BindingPolicy metadata. The guest
// independently checks shapes, source signatures and destructor identities.
const scalar = value => ({unit:0,i32:1,i64:2})[value];
function port(value) {
 if(typeof value!=='string')throw new TypeError('binding type must be a string');
 const mode=scalar(value);
 if(mode!==undefined)return {mode,identity:''};
 const match=/^\((resource|borrow) ([A-Za-z0-9:/@#._-]+)\)$/.exec(value);
 if(!match)throw new TypeError('unsupported resource source binding type: '+value);
 return {mode:match[1]==='resource'?3:4,identity:match[2]};
}
export function resourcePoliciesFromBindings(policy) {
 if(!Array.isArray(policy?.imports))throw new TypeError('expected BindingPolicy imports');
 return policy.imports.map(binding=>{
  if(typeof binding.module!=='string'||typeof binding.name!=='string'||typeof binding.suspends!=='boolean'||!Array.isArray(binding.params))throw new TypeError('invalid typed binding');
  const params=binding.params.map(port),result=port(binding.result);
  let operation=0,identity='';
  if(binding.resource){
   if(binding.resource.operation!=='close'||typeof binding.resource.kind!=='string')throw new TypeError('raw numeric resource factories/operations are not supported');
   operation=3;identity=binding.resource.kind;
  }else if(result.mode===3){operation=1;identity=result.identity;}
  else if(params[0]?.mode===4){operation=2;identity=params[0].identity;}
  if(params.some((p,i)=>p.mode===0||p.mode===3||(p.mode===4&&(operation!==2||i!==0||p.identity!==identity)))||result.mode===4)throw new TypeError('unsupported owned/borrowed binding signature');
  return {module:binding.module,name:binding.name,identity,operation,
   params:params.map(p=>p.mode),result:result.mode,suspends:Number(binding.suspends)};
 });
}
