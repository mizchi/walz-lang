import {parse} from 'acorn';

const marker='walz-native-borrow-captures-v1';
const isFunction=node=>['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression'].includes(node.type);
function children(node){
  return Object.values(node).flatMap(value=>Array.isArray(value)?value.filter(n=>n&&typeof n.type==='string')
    :value&&typeof value.type==='string'?[value]:[]);
}
function nodes(root,skipFunctions=false){
  const out=[],pending=[root];
  while(pending.length){
    const node=pending.pop();
    if(skipFunctions&&isFunction(node))continue;
    out.push(node);pending.push(...children(node));
  }
  return out;
}

// jco 0.23.0 stores JS objects in a capture table when lowering borrowed
// parameters, but does not retire those entries when an async export returns.
// Remove only that JS registration, after all canonical handles for its rep
// have gone. This never drops a resource/handle or changes canonical loan counts.
export function nativeBorrowCaptures(source){
  if(source.startsWith(`// ${marker}\n`)||!source.includes('rscTableCreateBorrow'))return source;
  const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'}),edits=[],patches=[];
  const functions=nodes(ast).filter(isFunction);
  let prefix='__walzBorrowCaptures';while(source.includes(prefix))prefix+='x';
  for(const fn of functions){
    if(fn.body.type!=='BlockStatement')continue;
    const own=nodes(fn.body,true);
    const calls=own.filter(n=>n.type==='CallExpression'&&n.callee.name==='rscTableCreateBorrow');
    const registrations=[];
    for(const call of calls){
      const [table,rep]=call.arguments;
      if(table?.type!=='Identifier'||rep?.type!=='Identifier')continue;
      if(!/^handleTable\d+$/.test(table.name))continue;
      // Resource aliases keep their capture identity across components, whose
      // handle tables have independent indices. Match the actual registration.
      const block=own.filter(n=>n.type==='BlockStatement'&&n.start<call.start&&n.end>call.end)
        .sort((a,b)=>(a.end-a.start)-(b.end-b.start))[0];
      const insertion=own.filter(n=>n.type==='CallExpression'&&n.start<call.start
        &&(!block||n.start>block.start)
        &&n.callee.type==='MemberExpression'&&/^captureTable\d+$/.test(n.callee.object.name)&&n.callee.property.name==='set'
        &&n.arguments[0]?.name===rep.name).sort((a,b)=>b.start-a.start)[0];
      if(!insertion)continue; // Locally defined resources need no JS capture.
      const capture=insertion.callee.object.name;
      const statement=own.find(n=>n.type==='ExpressionStatement'&&n.start<=call.start&&n.end>=call.end);
      if(!statement)throw new Error('native borrow capture lowering changed in the pinned transpiler');
      const value=source.slice(insertion.arguments[1].start,insertion.arguments[1].end);
      registrations.push([statement.end,statement.end,
        `\n${prefix}.push([${capture},${table.name},${rep.name},${value}]);\n`]);
    }
    if(!registrations.length)continue;
    patches.push({fn,registrations});
  }
  if(!patches.length)return source;
  const boundaries=new Set();
  for(const {fn}of patches){
    const outer=functions.filter(parent=>parent.start<fn.start&&parent.end>fn.end&&parent.body.type==='BlockStatement'
      &&nodes(parent.body,true).some(n=>n.type==='VariableDeclarator'&&n.id.name==='hostProvided'&&n.init?.value===false))
      .sort((a,b)=>(a.end-a.start)-(b.end-b.start))[0];
    boundaries.add(outer??fn);
  }
  const catchError=`catch(error){try{${prefix}Error(error);}catch{}throw error;}`;
  for(const {fn,registrations}of patches){
    edits.push(...registrations);
    edits.push([fn.body.start+1,fn.body.start+1,`\nconst ${prefix}=[];try{\n`]);
    edits.push([fn.body.end-1,fn.body.end-1,`
}${boundaries.has(fn)?catchError:''}finally{
  for(const [captures,table,rep,value]of ${prefix}){
    let live=false;
    for(let handle=1;handle*2<table.length;handle++){
      const scope=table[handle*2],entry=table[handle*2+1];
      if(entry!==undefined&&(scope&T_FLAG)===0&&entry%T_OWN===rep){live=true;break;}
    }
    if(!live&&captures.get(rep)===value)captures.delete(rep);
  }
  ${prefix}.length=0;
}
`]);
    boundaries.delete(fn);
  }
  for(const fn of boundaries){
    edits.push([fn.body.start+1,fn.body.start+1,'try{']);
    edits.push([fn.body.end-1,fn.body.end-1,`}${catchError}`]);
  }
  for(const[start,end,text]of edits.sort((a,b)=>b[0]-a[0]))source=source.slice(0,start)+text+source.slice(end);
  // A saved ComponentError stack must not retain the argument/guest closure.
  // Keep error identity and recurse through ordinary cause/AggregateError data.
  return `// ${marker}\n`+source+`
function ${prefix}Error(error,seen=new Set()){
  if(!(error instanceof Error)||seen.has(error))return;
  seen.add(error);try{void error.stack;}catch{}
  ${prefix}Error(Object.getOwnPropertyDescriptor(error,'cause')?.value,seen);
  const errors=Object.getOwnPropertyDescriptor(error,'errors')?.value;
  if(Array.isArray(errors))for(const nested of errors)${prefix}Error(nested,seen);
}
`;
}
