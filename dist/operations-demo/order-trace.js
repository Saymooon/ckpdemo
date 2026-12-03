(function(root){
'use strict';
// Trace simulated production jobs back to their original customer orders.
// A customer's completion is conservatively the end of every allocated job.
function summarize(result,sourceOrders){
 if(!sourceOrders)return null;
 const expected=new Map(),actual=new Map(),parents=new Map(),tasks=new Map();
 const key=(id,size)=>JSON.stringify([id,size]);
 for(const task of sourceOrders){
  if(tasks.has(task.id))throw Error('원본 부품 작업 ID가 중복됩니다.');
  tasks.set(task.id,task);
  if(!parents.has(task.parentId))parents.set(task.parentId,{id:task.parentId,style:task.style,po:task.po,lot:task.lot,qty:task.qty,due:task.due,dueTime:FlowModel.stamp(task.due),end:-Infinity,jobIds:new Set()});
  const parent=parents.get(task.parentId);
  if(parent.qty!==task.qty||parent.due!==task.due)throw Error('원본 주문의 수량·납기가 일치하지 않습니다.');
  for(const b of task.batches)expected.set(key(task.id,b.size),(expected.get(key(task.id,b.size))||0)+b.qty);
 }
 for(const job of result.orders){
  let qty=0;const sizeTotals=new Map();
  if(!Array.isArray(job.allocations)||!job.allocations.length)throw Error('주문별 물량 배분이 없습니다.');
  for(const a of job.allocations){
   const task=tasks.get(a.sourceTaskId),parent=parents.get(a.parentId);
   if(!task||!parent||task.parentId!==a.parentId||!Number.isInteger(a.qty)||a.qty<=0||task.due!==job.due||task.mold!==job.mold||task.colorKey!==job.colorKey)throw Error('원본 주문과 생산 작업의 배분이 일치하지 않습니다.');
   actual.set(key(a.sourceTaskId,a.size),(actual.get(key(a.sourceTaskId,a.size))||0)+a.qty);
   sizeTotals.set(a.size,(sizeTotals.get(a.size)||0)+a.qty);qty+=a.qty;
   parent.end=Math.max(parent.end,job.end);parent.jobIds.add(job.id);
  }
  const batches=new Map();for(const b of job.batches)batches.set(b.size,(batches.get(b.size)||0)+b.qty);
  if(qty!==job.qty||batches.size!==sizeTotals.size||[...batches].some(([s,q])=>sizeTotals.get(s)!==q))throw Error('배분 수량과 생산 작업 수량이 일치하지 않습니다.');
 }
 if(expected.size!==actual.size||[...expected].some(([k,q])=>actual.get(k)!==q))throw Error('원본 주문의 부품·사이즈별 물량에 누락 또는 중복이 있습니다.');
 return [...parents.values()].map(p=>({...p,jobIds:[...p.jobIds],onTime:p.end<=p.dueTime,lateHours:Math.max(0,(p.end-p.dueTime)/3600000)}));
}
root.OrderTrace={summarize};
})(globalThis);
