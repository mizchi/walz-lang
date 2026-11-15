// v17: bounded resource-loan traces, distinct from source/ABI acceptance.
export const event=(op,a=0,b=0,c=0)=>({op,a,b,c,start:0,end:1});
const e=event;
const start=[e(0,0,7),e(3,0),e(4,0,0,0)];
const normal=[e(6,0,0),e(9,0),e(11,0),e(2,0,7),e(12)];
const cancel=[e(6,0,0),e(10,0),e(11,0),e(2,0,7),e(12)];
export const canonicalLoanTraces=[
 [0,[...start,...normal],true],
 [1,[...start,e(9,0),e(12)],false],
 [2,[...start,e(7,0),...normal],true],
 [3,[...start,e(7,0),e(2,0,7),e(12)],false],
 [4,[...start,e(7,0),e(8,0),e(10,0),e(12)],false],
 [5,[...start,e(7,0),e(8,0),...cancel],true],
 [6,[...start,e(7,0),e(8,0),e(7,0),e(2,0,7),e(12)],false],
 [7,[...start,e(7,0),e(8,0),e(7,0),...cancel],true],
];
export const resourceLoanCases=[
 ...canonicalLoanTraces.map(([mode,events,ok])=>['canonical-'+mode,events,ok]),
 ['empty-finish',[e(12)],true],
 ['empty-input',[],false],
 ['normal-move',[e(0,0,7),e(1,0,1,7),e(2,1,7),e(12)],true],
 ['move-lent',[...start,e(1,0,1,7),...normal],false],
 ['dropped-is-still-lent',[...start,e(6,0,0),e(2,0,7),e(9,0),e(11,0),e(12)],false],
 ['returned-is-still-lent',[...start,e(6,0,0),e(9,0),e(2,0,7),e(11,0),e(12)],false],
 ['use-after-suspend',[...start,e(5,0,7,0),e(7,0),e(5,0,7,0),...normal],true],
 ['cancel-can-race-return',[...start,e(8,0),...normal],true],
 ['reuse-borrow',[...start,e(6,0,0),e(4,0,0,0),...normal],false],
 ['reuse-resource',[e(0,0,7),e(2,0,7),e(0,0,7),e(2,0,7),e(12)],false],
 ['reuse-task',[...start,...normal.slice(0,-2),e(3,0),e(2,0,7),e(12)],false],
 ['borrow-type-mismatch',[...start,e(5,0,8,0),...normal],false],
 ['borrow-task-mismatch',[...start,e(3,1),e(5,0,7,1),...normal],false],
 ['drop-type-mismatch',[e(0,0,7),e(2,0,8),e(12)],false],
 ['resolve-before-return',[...start,e(6,0,0),e(11,0),e(12)],false],
 ['cancel-without-request',[...start,...cancel],false],
 ['borrow-after-drop',[...start,e(6,0,0),e(5,0,7,0),e(9,0),e(11,0),e(2,0,7),e(12)],false],
 ['owner-leak',[e(0,0,7),e(12)],false],
 ['task-leak',[e(3,0),e(12)],false],
 ['trailing-event',[e(12),e(0,0,7)],false],
 ['noncanonical-fields',[e(12,1)],false],
 ['unknown-operation',[e(99)],false],
 ['invalid-resource-id',[e(0,4096,7),e(12)],false],
 ['invalid-type-id',[e(0,0,4096),e(12)],false],
 ['invalid-task-id',[e(3,1024),e(12)],false],
 ['invalid-range',[{...e(12),start:2,end:1}],false],
];
const nested=[...start,e(3,1),e(13,1,0,1),e(5,1,7,1),e(7,0),e(6,1,1),e(9,1),e(11,1)];
resourceLoanCases.push(
 ['nested-reborrow',[...nested,...normal],true],
 ['drop-borrow-while-reborrowed',[...nested.slice(0,5),e(6,0,0),e(12)],false],
 ['parent-drop-before-child-resolution',[...nested.slice(0,-1),e(6,0,0),e(12)],false],
 ['multiple-shared-borrows',[...start,e(4,1,0,0),e(5,0,7,0),e(5,1,7,0),e(6,1,0),...normal],true],
);
// Exhaustive one-step perturbations of four legal protocol states.
for(const [prefix,suffix] of [
 [[],[e(12)]],
 [[e(0,0,7)],[e(2,0,7),e(12)]],
 [start,normal],
 [[...start,e(6,0,0)],[e(9,0),e(11,0),e(2,0,7),e(12)]],
])for(let op=0;op<=13;op++)for(const a of [0,1])for(const b of [0,1,7])for(const c of [0,1]){
 resourceLoanCases.push(['finite-transition',[...prefix,e(op,a,b,c),...suffix],null]);
}
// v2 declarations name exactly the owners transferred out by a normal return.
export const resourceOutputCases=[
 ['returned-owner',[e(0,0,7),e(12)],[{owner:0,identity:7}],true],
 ['returned-move',[e(0,0,7),e(1,0,1,7),e(12)],[{owner:1,identity:7}],true],
 ['undeclared-owner',[e(0,0,7),e(12)],[],false],
 ['missing-owner',[e(12)],[{owner:0,identity:7}],false],
 ['consumed-owner',[e(0,0,7),e(2,0,7),e(12)],[{owner:0,identity:7}],false],
 ['wrong-output-kind',[e(0,0,7),e(12)],[{owner:0,identity:8}],false],
 ['duplicate-output',[e(0,0,7),e(12)],[{owner:0,identity:7},{owner:0,identity:7}],false],
 ['output-extra-leak',[e(0,0,7),e(0,1,7),e(12)],[{owner:0,identity:7}],false],
 ['output-still-lent',[...start,e(12)],[{owner:0,identity:7}],false],
 ['output-awaits-resolution',[...start,e(6,0,0),e(9,0),e(12)],[{owner:0,identity:7}],false],
 ['output-after-resolution',[...start,e(6,0,0),e(9,0),e(11,0),e(12)],[{owner:0,identity:7}],true],
 ['output-after-cancel',[...start,e(8,0),e(6,0,0),e(10,0),e(11,0),e(12)],[{owner:0,identity:7}],true],
 ['output-id-bound',[e(12)],[{owner:4096,identity:7}],false],
 ['output-kind-bound',[e(12)],[{owner:0,identity:4096}],false],
 ['output-negative-owner',[e(12)],[{owner:-1,identity:7}],false],
 ['output-negative-kind',[e(12)],[{owner:0,identity:-1}],false],
 ['output-count-bound',[e(12)],Array.from({length:257},(_,owner)=>({owner,identity:7})),false],
];
for(const[index,[,events]]of resourceLoanCases.entries())
 for(const outputs of [[],[{owner:0,identity:7}],[{owner:0,identity:8}],[{owner:1,identity:7}]])
  resourceOutputCases.push([`output-transition-${index}-${outputs[0]?.owner??'empty'}-${outputs[0]?.identity??0}`,events,outputs,null]);
