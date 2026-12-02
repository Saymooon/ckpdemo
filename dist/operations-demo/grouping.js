(function(root){
'use strict';
// Retain order/size allocations while pooling compatible production work.
function build(plan,c,target=1200){
 const groups=new Map();
 for(const order of plan){
  if(!order.batches||!order.colorKey||!order.mold)throw Error('금형·색상·사이즈 정보가 있는 입력이 필요합니다.');
  const key=JSON.stringify([order.release,order.due,order.colorKey,order.mold]);
  if(!groups.has(key))groups.set(key,{sample:order,sizes:new Map()});
  const g=groups.get(key);
  for(const b of order.batches){if(!g.sizes.has(b.size))g.sizes.set(b.size,[]);g.sizes.get(b.size).push({orderId:order.id,parentId:order.parentId||order.id,qty:b.qty,size:b.size});}
 }
 const chunks=[];
 for(const g of groups.values()){
  let chunk;
  const fresh=()=>({ ...g.sample,id:'campaign-'+(chunks.length+1),style:'색상·금형 묶음',po:'여러 주문 합산',lot:'배분 내역 유지',name:g.sample.colorKey+' / '+g.sample.mold,qty:0,batches:[],allocations:[],assignedMachine:undefined });
  for(const [size,allocs] of [...g.sizes].sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true}))){
   for(const source of allocs){let left=source.qty;while(left>0){
    if(!chunk){chunk=fresh();chunks.push(chunk);}
    const q=Math.min(left,target-chunk.qty);chunk.qty+=q;left-=q;
    const last=chunk.batches.at(-1);if(last?.size===size)last.qty+=q;else chunk.batches.push({size,qty:q});
    chunk.allocations.push({...source,qty:q});
    if(chunk.qty>=target)chunk=null;
   }}
  }
 }
 // Long chunks first, then choose a press by estimated finish including changes.
 chunks.sort((a,b)=>b.qty-a.qty||a.colorKey.localeCompare(b.colorKey));
 const count=c.baseInjectionMachines||40,rate=c.injectionRate/count;
 const machines=Array.from({length:count},(_,index)=>({index,hours:0,color:null,mold:null}));
 for(const job of chunks){
  let best;
  for(const m of machines){const setup=(m.color!==null&&m.color!==job.colorKey?c.colorChangeMinutes/60:0)+(m.mold!==null&&m.mold!==job.mold?c.moldChangeMinutes/60:0);
   const end=m.hours+setup+job.qty/rate+Math.max(0,job.batches.length-2)*c.moldChangeMinutes/120;
   if(!best||end<best.end)best={m,end};
  }
  job.assignedMachine=best.m.index;best.m.hours=best.end;best.m.color=job.colorKey;best.m.mold=job.mold;
 }
 return chunks;
}
const api={build};if(typeof module!=='undefined')module.exports=api;else root.FlowGrouping=api;
})(globalThis);
