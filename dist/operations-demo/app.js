'use strict';
const $=s=>document.querySelector(s),D=FLOW_DATA,M=FlowModel,scene=new FlowScene($('#scene'));const demoPlan=D.plan;let plan=structuredClone(demoPlan),inputPlan=structuredClone(demoPlan),result,now,playing=false,last=0,raf=0;
const fmt=n=>Math.round(n).toLocaleString('ko-KR'),date=n=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(n));
let importedMode=null,dispatchPolicy=null,groupComparison=null,orderPage=0;
let visibleOrderIndices=new Set();
const observed=D.observedRates,observedHours=observed.productionDays*observed.hoursPerDay;
function config(){return{dispatchPolicy,moldInventoryMode:"unlimited",toolChanges:importedMode!=="capacity-lower-bound",colorChangeMinutes:D.setup.colorMinutes,moldChangeMinutes:D.setup.moldMinutes,startHour:6,shiftHours:24,sundayOff:false,injectionRate:observed.injectionQty/observedHours,uvRate:observed.uvQty/observedHours,packRate:+$('#packRate').value,waitHours:+$('#wait').value,lotSize:100,uvMachines:FlowLayout.uv.length,...Operations.config()};}
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',2600)}
function pause(){playing=false;$('#play').textContent='▶';$('#play').setAttribute('aria-label','시간 재생');cancelAnimationFrame(raf)}
function marginLabel(o){const mins=Math.abs(Math.floor(o.dueTime/60000)-Math.floor(o.end/60000));if(!mins)return o.end===o.dueTime?'납기 시각에 완료':`1분 미만 ${o.end<o.dueTime?'빠름':'지연'}`;const h=Math.floor(mins/60),m=mins%60;return `${h?h+'시간 ':''}${m?m+'분 ':''}${o.end<=o.dueTime?'빠름':'지연'}`;}
function deadlineChart(o,i,axisEnd){
 const node=document.createElement('div');node.className='deadline-chart';node.id='chart-'+i;
 const start=Math.min(...result.lots.filter(l=>l.order===i).map(l=>l.stages[0].start));
 const pct=t=>Math.max(0,Math.min(100,100*(t-result.start)/(axisEnd-result.start)));
 node.dataset.start=start;node.dataset.axisEnd=axisEnd;
 const track=document.createElement('div');track.className='date-track';
 const run=document.createElement('div');run.className='date-run';run.id='bar-'+i;run.style.left=pct(start)+'%';run.style.width='0%';
 const deadline=document.createElement('i');deadline.className='date-due';deadline.style.left=pct(o.dueTime)+'%';deadline.title='조립일 납기 '+date(o.dueTime);
 track.append(run,deadline);node.append(track);
 const margin=document.createElement('div');margin.className='date-margin';margin.id='margin-'+i;node.append(margin);return node;
}
function groupColor(key){
 let hash=0;for(const char of key)hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
 const h=(hash%360)/60,s=.42,l=.58,c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h%2-1)),m=l-c/2;
 const rgb=h<1?[c,x,0]:h<2?[x,c,0]:h<3?[0,c,x]:h<4?[0,x,c]:h<5?[x,0,c]:[c,0,x];
 return '#'+rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');
}
function buildLegend(){
 const host=$('#legend');host.replaceChildren();const many=result.orders.length>12,groups=new Map();
 result.orders.forEach((o,i)=>{const key=many?(o.colorKey||o.id):o.id,color=many?groupColor(key):FlowColors[(o.colorIndex??i)%FlowColors.length];
  result.plan[i].displayColor=color;o.displayColor=color;
  if(!groups.has(key))groups.set(key,{label:many?key:'주문 '+o.id.replace('order-',''),color,count:0});groups.get(key).count++;
 });
 let list=host;
 if(many){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=`재질·색상 ${groups.size}그룹 · 작업 ${result.orders.length}개 — 범례 보기`;details.append(summary);list=document.createElement('div');list.className='legend-list';details.append(list);host.append(details);}
 for(const g of groups.values()){const span=document.createElement('span'),dot=document.createElement('i');dot.style.background=g.color;span.append(dot,document.createTextNode(g.label+(many?` · ${g.count}작업`:'')));list.append(span);}
 if(many){const note=document.createElement('small');note.textContent='모형의 구분색이며 실제 제품 색상이 아닙니다.';list.append(note);}
}
function buildOrderPage(){
 const host=$('#orders');host.replaceChildren();visibleOrderIndices=new Set();
 const count=result.orders.length,pageSize=20,pages=Math.ceil(count/pageSize);orderPage=Math.max(0,Math.min(orderPage,pages-1));
 const nav=document.createElement('div');nav.className='order-pagination';
 const label=document.createElement('span');label.textContent=`생산 작업 ${orderPage*pageSize+1}–${Math.min(count,(orderPage+1)*pageSize)} / ${count}`;
 nav.append(label);
 if(pages>1)for(const [text,delta] of [['이전',-1],['다음',1]]){const b=document.createElement('button');b.textContent=text;b.disabled=orderPage+delta<0||orderPage+delta>=pages;b.onclick=()=>{orderPage+=delta;buildOrderPage();render();};nav.append(b);}
 host.append(nav);
 const axisEnd=Math.max(result.end,...result.orders.map(o=>o.dueTime))+M.H*2;
 result.orders.slice(orderPage*pageSize,(orderPage+1)*pageSize).forEach((o,j)=>{const i=orderPage*pageSize+j;visibleOrderIndices.add(i);
  const el=document.createElement('div');el.className='order';const row=document.createElement('div');row.className='order-head';const name=document.createElement('b');name.textContent=`${o.id.replace('order-','')}. ${o.name}`;const flag=document.createElement('span');flag.id='flag-'+i;row.append(name,flag);
  const target=document.createElement('small');target.textContent=`납기 ${date(o.dueTime)} · 수량 ${fmt(o.qty)} · ${o.colorName||''}`;const end=document.createElement('small');end.id='end-'+i;end.hidden=true;const current=document.createElement('small');current.id='done-'+i;el.append(row,target,end,deadlineChart(o,i,axisEnd),current);host.append(el);
 });
}
function compute(){try{const next=M.simulate(plan,config());pause();result=next;now=result.start;$('#verdict').dataset.phase='';$('#rates').textContent=`관측 평균 처리량 / h · IP ${fmt(result.config.injectionRate)} · UV ${fmt(result.config.uvRate)} · 출하 준비 ${fmt(result.config.packRate)} (계획 수량단위) · 동일속도 환산: IP 1대 ${(result.config.injectionRate/40).toFixed(1)}/h, UV 1대 ${(result.config.uvRate/8).toFixed(1)}/h`;
orderPage=0;buildLegend();buildOrderPage();render();return true}catch(e){pause();$('#verdict').className='result late';$('#verdict').textContent='입력값 확인: '+e.message;toast('입력을 수정하면 다시 계산합니다.');return false}}
function revealResult(){
 const finished=now>=result.end,phase=finished?'finished':now<=result.start?'ready':'running',verdict=$('#verdict');
 if(verdict.dataset.phase!==phase){
  verdict.dataset.phase=phase;verdict.replaceChildren();const late=result.orders.filter(o=>!o.onTime).length;
  verdict.className='result'+(late?' late':'');
  verdict.append(document.createTextNode(late?`예상 ${late}개 작업 납기 초과`:'모든 작업 납기 준수 예상'));
  const detail=document.createElement('small');detail.textContent=`예상 완료 ${date(result.end)} · ${dispatchPolicy==='campaign'?'설비별 묶음 배정':'파일 순서·기존 배정'} · `+(finished?'재생 완료':phase==='ready'?'계산 완료 / 재생 대기':'과정 재생 중');verdict.append(detail);
  $('.kpis').hidden=false;$('#ontime').textContent=`${result.orders.length-late} / ${result.orders.length}작업`;$('#maxlate').textContent=Math.max(...result.orders.map(o=>o.lateHours)).toFixed(1)+'h';
 }
}
function render(){revealResult();const s=M.snapshot(result,now),q=s.sums;$('#clock').textContent=date(now)+' KST';$('#progress').textContent=`완료 ${fmt(q.done)} / ${fmt(result.total)} · ${Math.round(q.done/result.total*100)}%`;$('#timeline').value=1000*(now-result.start)/(result.end-result.start||1);$('#buffer-wip').textContent=fmt(q.buffer);$('#uv-wip').textContent=fmt(q.uv);$('#uv-q').textContent='대기 '+fmt(q.uvQueue);$('#pack-wip').textContent=fmt(q.pack);$('#pack-q').textContent='대기 '+fmt(q.packQueue);s.done.forEach((n,i)=>{if(!visibleOrderIndices.has(i))return;$('#done-'+i).textContent=`생산 진행 ${fmt(n)} / ${fmt(plan[i].qty)} · ${Math.round(n/plan[i].qty*100)}%`;const o=result.orders[i],chart=$('#chart-'+i),start=+chart.dataset.start,axisEnd=+chart.dataset.axisEnd;const cursor=Math.min(now,o.end),late=cursor>o.dueTime;const done=now>=o.end,flag=$('#flag-'+i),end=$('#end-'+i);flag.textContent=done?(o.onTime?'납기 준수':'납기 미준수'):now<start?'투입 대기':late?'납기 초과':'생산 중';flag.className=late?'late':done?'ok':'';end.hidden=!done;end.textContent=done?'최종 완료 '+date(o.end):'';const bar=$('#bar-'+i);bar.style.width=100*Math.max(0,cursor-start)/(axisEnd-result.start)+'%';bar.classList.toggle('overdue',late);const margin=$('#margin-'+i);margin.className='date-margin '+(late?'late':'ok');margin.textContent=now>=o.end?'완료 · '+marginLabel(o):now<start?'투입 대기':late?'생산 중 · 납기 초과':'생산 중 · 납기 이내';chart.setAttribute('aria-label',margin.textContent+', 완료 수량 '+fmt(n)+' / '+fmt(o.qty)+', 납기 '+date(o.dueTime))});const isActive=(l,n)=>FlowCalendar.active(l.stages[n].segments,now);
const ipActive=result.lots.filter(l=>isActive(l,0)),uvActive=result.lots.filter(l=>isActive(l,1));
const activeQty=ipActive.reduce((sum,lot)=>sum+lot.qty,0),pausedQty=q.injection-activeQty;
$('#ip-wip').textContent=fmt(activeQty);
$('#ip-q').textContent='대기 '+fmt(q.injectionQueue)+' · 미투입 '+fmt(q.unreleased)+(pausedQty?' · 작업 중단 '+fmt(pausedQty):'');
const currentMachines=result.config.machines.filter(m=>(m.availableFrom??-Infinity)<=now);
const available=currentMachines.filter(m=>!(m.downFrom<=now&&now<m.downUntil));
const off=!FlowCalendar.active(result.workWindows,now);
const changes=new Set(result.setupEvents.filter(e=>FlowCalendar.active(e.segments,now)).map(e=>e.machine));
$('#machine-status').textContent=(off?'근무 외 시간':'작업 시간')+' · IP '+new Set(ipActive.map(l=>l.stages[0].machine)).size+'/'+available.length+(currentMachines.length>available.length?' · 정지 '+(currentMachines.length-available.length)+'대':'')+' · UV '+uvActive.length+'/'+result.config.uvMachines+' · 교체 '+changes.size+'대';
$('#model-tag-extra')?.remove();scene.set(result,now)}
function tick(t){if(!playing)return;if(last)now=Math.min(result.end,now+(t-last)/1000*+$('#speed').value*M.H);last=t;render();if(now>=result.end){pause();return}raf=requestAnimationFrame(tick)}
$('#play').onclick=()=>{if(playing){pause();return}if(now>=result.end)now=result.start;playing=true;last=0;$('#play').textContent='Ⅱ';$('#play').setAttribute('aria-label','일시 정지');raf=requestAnimationFrame(tick)};$('#restart').onclick=()=>{pause();now=result.start;render()};$('#timeline').oninput=()=>{pause();now=result.start+(result.end-result.start)*+$('#timeline').value/1000;render()};$('#finish').onclick=()=>{pause();now=result.end;render()};
for(const id of ['wait','packRate'])$('#'+id).addEventListener('change',()=>{Operations.clearResults();compute()});
function sequence(kind){const rows=structuredClone(inputPlan);if(kind==='edd')rows.sort((a,b)=>M.stamp(a.due)-M.stamp(b.due));if(kind==='spt')rows.sort((a,b)=>a.qty-b.qty);if(kind==='reverse')rows.reverse();return rows;}
$("#base").onclick=()=>Operations.reset();

document.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.target.matches('input,button,select,textarea')&&!document.querySelector('dialog[open]')){e.preventDefault();$('#play').click()}});
// Import stays in this browser; no production data is uploaded.
$('#importPlan').onclick=()=>$('#planFile').click();
$('#planFile').onchange=async e=>{
 try{
  const file=e.target.files[0];if(!file)return;
  const payload=JSON.parse(await file.text()),rows=payload.plan;
  const mode=payload.mode||'full';
  if(!['full','capacity-lower-bound'].includes(mode))throw Error('지원하지 않는 실행 모드입니다.');
  const policy=payload.dispatchPolicy==='campaign'?'campaign':null;
  const candidate={...config(),dispatchPolicy:policy,toolChanges:mode!=='capacity-lower-bound',waitHours:1,packRate:1500,injectionMachines:40,baseInjectionMachines:40,uvMachines:8,machines:Array.from({length:40},(_,index)=>({index})),week:Array.from({length:7},()=>({start:0,minutes:1440}))};
  M.simulate(rows,candidate);
  Operations.reset();
  dispatchPolicy=policy;groupComparison=null;$('#groupResults').replaceChildren();importedMode=mode;plan=structuredClone(rows);inputPlan=structuredClone(rows);
  Operations.clearResults();
  $('.start-value').textContent=date(M.stamp(rows[0].release))+' KST';
  $('#importStatus').textContent=`${file.name} · 생산 작업 ${rows.length}건 · 공정 수량 ${fmt(rows.reduce((n,r)=>n+r.qty,0))} · `+(mode==='capacity-lower-bound'?'교체시간·금형 제약 제외 하한 검증. 정밀 생산계획이 아닙니다.':'금형·색상 교체 반영')+(payload.moldSizeBasis==='distinct-shoe-size'?' · 신발 사이즈별 별도 금형 가정':'')+' · 파일 순서로 계산했습니다. 묶음 비교는 별도로 실행하세요. · 불러오기 기준: 프레스 40대·UV 8대·24시간';
  compute();
 }catch(err){toast('불러오기 실패: '+err.message)}finally{e.target.value='';}
};
function comparisonLine(label,r){
 const p=document.createElement('p');
 p.textContent=`${label} · 완료 ${date(r.end)} · 색상 ${r.toolStats.colorChanges}회 · 금형 ${r.toolStats.moldChanges}회`;
 return p;
}
$('#compareGrouping').onclick=async()=>{
 const button=$('#compareGrouping'),panel=$('#groupResults');
 button.disabled=true;pause();panel.replaceChildren();
 try{
  const c=config();if(!c.toolChanges)throw Error('교체시간을 반영하는 전체 입력에서 비교해 주세요.');
  if(c.machines.length!==40||c.machines.some(m=>m.downFrom!==undefined||m.availableFrom!==undefined)||c.week.some(d=>d.minutes!==1440))throw Error('묶음 비교는 프레스 40대·UV 8대·24시간·정비 없음 조건에서 지원합니다. 최초 계획으로 설정을 복원해 주세요.');
  const source=structuredClone(groupComparison?.source||plan);
  if(!groupComparison&&dispatchPolicy==='campaign')throw Error('비교하려면 묶기 전 주문 입력 파일을 먼저 불러와 주세요.');
  const baseline=M.simulate(source,{...c,dispatchPolicy:null});let best=null;
  const intro=document.createElement('p');intro.textContent='1. 같은 재질·색상·금형·사이즈 물량 합산 → 2. 묶음 크기 비교 → 3. 설비별 연속 생산 배정';panel.append(intro,comparisonLine('기존 배정',baseline));
  const status=document.createElement('p');status.setAttribute('role','status');panel.append(status);
  for(const target of [600,900,1200,1600,2400]){
   status.textContent=`묶음 크기 ${fmt(target)} 비교 중…`;await new Promise(resolve=>setTimeout(resolve,20));
   const rows=FlowGrouping.build(source,c,target),r=M.simulate(rows,{...c,dispatchPolicy:'campaign'});
   panel.append(comparisonLine(`묶음 ${fmt(target)}`,r));if(!best||r.end<best.end)best=r;
  }
  groupComparison={source,baseline,best};
  const due=Math.min(...source.map(o=>M.stamp(o.due))),ok=best.orders.every(o=>o.onTime);
  status.textContent=ok?`전체 작업 납기 준수 · 공통 납기 대비 ${((due-best.end)/M.H).toFixed(1)}시간 여유`:'이번 후보에서 전량 납기 준수 계획을 찾지 못했습니다.';
  const note=document.createElement('small');note.textContent='순서뿐 아니라 설비 배정도 바꾼 결과입니다. 최초 장착 0분·금형 무제한·관측 평균속도 가정을 유지합니다. 입력에서 제외한 부품은 이 결과에 포함되지 않습니다.';panel.append(note);
  for(const [label,rows,policy] of [['기존 배정 보기',source,null],['묶음 생산 적용·재생',best.plan,'campaign']]){
   const b=document.createElement('button');b.className='wide';b.textContent=label;b.onclick=()=>{pause();plan=structuredClone(rows);dispatchPolicy=policy;Operations.clearResults();compute();$('#importStatus').textContent=policy?'설비별 묶음 생산 적용 · 주문·사이즈별 수량 배분 유지':'기존 주문 순서·배정으로 복원';if(policy)$('#play').click();};panel.append(b);
  }
 }catch(err){const p=document.createElement('p');p.textContent=err.message;panel.append(p);}finally{button.disabled=false;}
};
$('#evidenceButton').onclick=()=>window.open('evidence.html','_blank');
// Pointer-based drag handle supports mouse, pen and touch without dragging input text.
function attachOrderDrag(handle,tr){
 let drag=null;const surface=$('#planDialog');
 const finish=()=>{if(!drag)return;tr.classList.remove('dragging');handle.setAttribute('aria-pressed','false');if(surface.hasPointerCapture(drag.pointer))surface.releasePointerCapture(drag.pointer);drag=null;surface.removeEventListener('pointermove',movePointer);};
 handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();drag={pointer:e.pointerId};surface.setPointerCapture(e.pointerId);surface.addEventListener('pointermove',movePointer);tr.classList.add('dragging');handle.setAttribute('aria-pressed','true');});
 const movePointer=e=>{if(!drag||drag.pointer!==e.pointerId)return;e.preventDefault();const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('#planRows tr');if(target&&target!==tr){const box=target.getBoundingClientRect();if(e.clientY<box.top+box.height/2)target.before(tr);else target.after(tr);}const dialog=$('#planDialog'),bounds=dialog.getBoundingClientRect();if(e.clientY<bounds.top+65)dialog.scrollTop-=18;else if(e.clientY>bounds.bottom-65)dialog.scrollTop+=18;};
 handle.addEventListener('pointerdown',()=>{surface.addEventListener('pointerup',finish,{once:true});surface.addEventListener('pointercancel',finish,{once:true});surface.addEventListener('lostpointercapture',finish,{once:true});});
 handle.addEventListener('keydown',e=>{if(!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const other=e.key==='ArrowUp'?tr.previousElementSibling:tr.nextElementSibling;if(other){if(e.key==='ArrowUp')other.before(tr);else other.after(tr);handle.focus();}});
}
function row(p){
 const tr=document.createElement('tr');tr._plan=structuredClone(p);
 const grip=document.createElement('td'),handle=document.createElement('button');handle.type='button';handle.className='drag-handle';handle.textContent='⠿';handle.setAttribute('aria-label','드래그로 순서 이동');handle.title='드래그 또는 방향키로 순서 변경';attachOrderDrag(handle,tr);grip.append(handle);tr.append(grip);
 const item=document.createElement('td'),title=document.createElement('strong'),sub=document.createElement('small');title.textContent=p.style||p.name;sub.textContent=`${p.id} · PO ${p.po||'—'} · LOT ${p.lot||'—'}`;item.append(title,sub);tr.append(item);
 for(const value of [fmt(p.qty),date(M.stamp(p.release)),date(M.stamp(p.due))]){const td=document.createElement('td');td.textContent=value;tr.append(td)}$('#planRows').append(tr);
}
function readRows(){return [...$('#planRows').rows].map(tr=>structuredClone(tr._plan))}
function fillRows(rows){$('#planRows').replaceChildren();rows.forEach(row)}
$('#editPlan').onclick=()=>{pause();$('#error').textContent='';fillRows(plan);$('#planDialog').showModal()};$('#closePlan').onclick=()=>$('#planDialog').close();$('#sample').onclick=()=>fillRows(inputPlan);
$('#planForm').onsubmit=e=>{e.preventDefault();try{const draft=readRows();M.simulate(draft,config());plan=draft;Operations.clearResults();document.querySelectorAll('.presets button').forEach(b=>b.classList.remove('active'));compute();$('#planDialog').close();toast('변경한 순서로 다시 계산했습니다.')}catch(err){$('#error').textContent=err.message}};
compute();

for(const [id,type] of [['flowView','flow'],['layoutView','layout']])$('#'+id).onclick=()=>{scene.view(type);$('#flowView').classList.toggle('active',type==='flow');$('#layoutView').classList.toggle('active',type==='layout');document.querySelector('.model-tag').textContent=type==='layout'?'A동 상대 배치 · 신규 설비 위치 예시':'IP 사출 투입부터 출하 준비까지';};

$('#layoutView').click();

Operations.init({
 scene,
 get:()=>({ rows:structuredClone(plan), initial:structuredClone(inputPlan), config:config() }),
 apply:(rows,{ packRate, waitHours }={})=>{
  dispatchPolicy=rows.every(p=>Number.isInteger(p.assignedMachine))?'campaign':null;
  plan=structuredClone(rows);
  if(packRate!==undefined) $('#packRate').value=packRate;
  if(waitHours!==undefined) $('#wait').value=waitHours;
  $('#base').classList.toggle('active',JSON.stringify(plan)===JSON.stringify(inputPlan));
  compute();
 }
});
