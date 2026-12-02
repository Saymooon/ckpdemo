(function(){
const colors=['#a99bd3','#83b5a0','#d9a171','#8fa7c7','#d499ac','#72a6ab'];
class Scene{
constructor(canvas){
 this.canvas=canvas;
 this.ctx=canvas.getContext('2d');
 this.yaw=-.22;
 this.top=false;
 this.zoom=1;
 this.time=0;
 this.rotation=null;
 this.presses=[];
 canvas.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0)return;
  const index=this.pressAt(event.clientX,event.clientY);
  if(index!==undefined&&this.equipment?.start(event,index))return;
  this.rotation={pointer:event.pointerId,x:event.clientX};
  canvas.setPointerCapture(event.pointerId);
 });
 canvas.addEventListener('pointermove',event=>{
  if(this.rotation?.pointer===event.pointerId){
   this.yaw+=(event.clientX-this.rotation.x)*.005;
   this.rotation.x=event.clientX;
   this.draw();
  }else if(event.pointerType==='mouse'){
   const index=this.pressAt(event.clientX,event.clientY);
   canvas.classList.toggle('over-press',index!==undefined&&!!this.equipment?.canDrag(index));
  }
 });
 const stopRotation=event=>{if(this.rotation?.pointer===event.pointerId)this.rotation=null;};
 canvas.addEventListener('pointerup',stopRotation);
 canvas.addEventListener('pointercancel',stopRotation);
 canvas.addEventListener('lostpointercapture',stopRotation);
 canvas.addEventListener('wheel',event=>{
  event.preventDefault();
  this.zoom=Math.max(.6,Math.min(1.65,this.zoom-event.deltaY*.001));
  this.draw();
 },{passive:false});
 new ResizeObserver(()=>this.draw()).observe(canvas);
}
pressAt(clientX,clientY){
 const rect=this.canvas.getBoundingClientRect();
 const x=clientX-rect.left,y=clientY-rect.top;
 // Test frontmost presses first, using the projected body of each press.
 for(const press of this.presses.slice().reverse()){
  const corners=[];
  for(const dx of [-19,19])for(const dy of [-24.5,24.5])for(const z of [2,34]){
   corners.push(this.project(press.x+dx,press.y+dy,z));
  }
  if(x>=Math.min(...corners.map(p=>p[0]))&&x<=Math.max(...corners.map(p=>p[0]))
   &&y>=Math.min(...corners.map(p=>p[1]))&&y<=Math.max(...corners.map(p=>p[1])))return press.index;
 }
}
set(result,t){this.result=result;this.time=t;this.draw()}
view(type){this.top=type==='top';if(type==='reset'){this.yaw=-.22;this.zoom=1;this.top=false}this.draw()}
project(x,y,z){const c=Math.cos(this.yaw),s=Math.sin(this.yaw),xx=x*c-y*s,yy=x*s+y*c;return[this.w*.51+xx*this.scale,this.h*(this.top?.49:.52)+(yy*(this.top?.95:.48)-z*(this.top?.15:.90))*this.scale]}
poly(points,fill,stroke){const ctx=this.ctx;ctx.beginPath();points.forEach((p,i)=>{let v=this.project(...p);i?ctx.lineTo(...v):ctx.moveTo(...v)});ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.7;ctx.stroke()}}
shade(c,n){const rgb=c.match(/\w\w/g).map(x=>parseInt(x,16));return '#'+rgb.map(x=>Math.max(0,Math.min(255,Math.round(x+n))).toString(16).padStart(2,'0')).join('')}
box(x,y,z,w,d,h,color){const a=[x-w/2,y-d/2,z],b=[x+w/2,y-d/2,z],c=[x+w/2,y+d/2,z],d0=[x-w/2,y+d/2,z];let top=[a,b,c,d0].map(p=>[p[0],p[1],z+h]);this.poly([b,c,top[2],top[1]],this.shade(color,-22),'#36504120');this.poly([c,d0,top[3],top[2]],this.shade(color,-8),'#36504120');this.poly(top,this.shade(color,13),'#36504120')}
text(txt,x,y,z,size=13,color='#5c7064'){const p=this.project(x,y,z);this.ctx.fillStyle=color;this.ctx.font=`${size+2}px Segoe UI`;this.ctx.textAlign='center';this.ctx.fillText(txt,...p)}
stopBadge(press, stopped) {
 const [x,y]=this.project(press.x,press.y,45);
 const ctx=this.ctx,r=8;
 ctx.save();
 ctx.beginPath();
 ctx.arc(x,y,r+2,0,Math.PI*2);
 ctx.fillStyle='#fff';
 ctx.fill();
 ctx.beginPath();
 ctx.arc(x,y,r,0,Math.PI*2);
 ctx.moveTo(x-r*.7,y-r*.7);
 ctx.lineTo(x+r*.7,y+r*.7);
 ctx.strokeStyle=stopped?'#bd3832':'#5d6b63';
 ctx.lineWidth=2.5;
 ctx.stroke();
 ctx.restore();
}
progress(stage,t){let spent=0,total=0;for(const[a,b]of stage.segments){total+=b-a;spent+=Math.max(0,Math.min(t,b)-a)}return total?Math.max(0,Math.min(1,spent/total)):0}
draw(){const cvs=this.canvas,ctx=this.ctx,r=cvs.getBoundingClientRect();if(!r.width)return;const dpr=Math.min(devicePixelRatio||1,2);if(cvs.width!==Math.round(r.width*dpr)||cvs.height!==Math.round(r.height*dpr)){cvs.width=Math.round(r.width*dpr);cvs.height=Math.round(r.height*dpr)}ctx.setTransform(dpr,0,0,dpr,0,0);this.w=r.width;this.h=r.height;const showExpansion=this.equipment?.showBay()||this.result?.config.machines.some(spec=>spec.availableFrom!==undefined);this.scale=Math.min(r.width/(showExpansion?1220:1120),r.height/(this.top?1200:780))*this.zoom;ctx.clearRect(0,0,this.w,this.h);
const L=FlowLayout;this.box(0,0,-12,980,540,12,'#d9e2d3');
// Rotated building A: two equipment banks and the central UV aisle.
this.box(0,0,0,940,22,1,'#eef0de');
for(const zone of L.zones){this.box(zone.x,zone.y,0,zone.w,zone.d,1,zone.id%2?'#e4eadd':'#d7e2d3');for(const offset of [-18,18])this.box(zone.x+offset,zone.y,2,8,170,5,'#bccbb9');this.text('ZONE '+zone.id,zone.x,zone.y>0?252:-255,0,11,'#687f64');}
const ipBusy=new Map(),uvBusy=new Map();if(this.result)for(const l of this.result.lots){const st=FlowModel.state(l,this.time);if(st==='injection'&&FlowCalendar.active(l.stages[0].segments,this.time))ipBusy.set(l.stages[0].machine,l);if(st==='uv'&&FlowCalendar.active(l.stages[1].segments,this.time))uvBusy.set(l.stages[1].machine,l);}
const lotColor=l=>this.result.plan[l.order].displayColor||colors[(this.result.plan[l.order].colorIndex??l.order)%colors.length];
const changing=new Set((this.result?.setupEvents||[]).filter(e=>FlowCalendar.active(e.segments,this.time)).map(e=>e.machine));
const specs=new Map((this.result?.config.machines||[]).map(spec=>[spec.index,spec]));
if(showExpansion){
 this.box(456,0,-12,132,455,12,'#dce8dd');
 for(const {x,y} of L.injection.filter(press=>press.expansion))this.box(x,y,1,47,52,1,'#b6cdb7');
 this.text('증설 구역',456,238,1,10,'#4c6a52');
}
const machines=[...L.injection.map((m,i)=>({ ...m,index:i,type:'IP',busy:ipBusy.get(i),changing:changing.has(i),spec:specs.get(i) })).filter(m=>m.spec),...L.uv.map((m,i)=>({...m,type:'UV',busy:uvBusy.get(i)}))].sort((a,b)=>(a.x*Math.sin(this.yaw)+a.y*Math.cos(this.yaw))-(b.x*Math.sin(this.yaw)+b.y*Math.cos(this.yaw)));
this.presses=machines.filter(m=>m.type==='IP');
const downMachines=new Set(this.presses
 .filter(m=>m.spec.downFrom<=this.time&&this.time<m.spec.downUntil).map(m=>m.index));
for(const m of machines){
 const stopped=m.type==='IP'&&downMachines.has(m.index);
 const planned=m.spec?.availableFrom>this.time;
 const color=stopped?'#929795':planned?'#d0dcd1':m.changing?'#e7b24f':m.busy?lotColor(m.busy):(m.type==='IP'?(m.spec.availableFrom!==undefined?'#78aa91':'#a8bba3'):'#b6adcb');
 if(m.type==='IP'){
  this.box(m.x,m.y,1,38,49,7,stopped?'#9c9f9d':'#a6b29e');
  this.box(m.x,m.y-12,8,33,19,25,color);
  this.box(m.x,m.y+14,8,33,15,17,color);
  this.box(m.x,m.y,17,25,13,7,stopped?'#696e6b':'#738471');
 }else{
  this.box(m.x,m.y,2,91,18,19,color);
  this.box(m.x,m.y,22,80,14,3,color);
 }
 if(m.type!=='IP'||!(this.time<m.spec.downUntil)){
  this.text(m.type==='IP'?String(m.number).padStart(2,'0'):'UV '+m.number,m.x,m.y,m.type==='IP'?41:34,10,m.busy?'#293c31':'#61705f');
 }
}
// Market and finishing are a logical output area, not an invented counted machine.
this.box(300,153,0,165,180,2,'#e8dfc8');this.text('MARKET',300,130,4,13,'#776d53');this.text('검사 / 출하 준비',300,165,4,11,'#776d53');
if(!this.result)return;
const counters={};const items=[];
for(const l of this.result.lots){const st=FlowModel.state(l,this.time);if(st==='unreleased')continue;
// A held lot remains on its press in the schedule, without a moving production marker.
if(st==='injection'&&(downMachines.has(l.stages[0].machine)||!FlowCalendar.active(l.stages[0].segments,this.time)))continue;
const n=counters[st]||0;counters[st]=n+1;if(n>=(st==='injection'?this.presses.length*2:st==='uv'?8:24))continue;let x,y,z=10;
if(st==='injectionQueue'){x=-455+(n%3)*10;y=-90+Math.floor(n/3)*11;}
if(st==='injection'){const m=L.injection[l.stages[0].machine],f=this.progress(l.stages[0],this.time);x=m.x+(l.stages[0].side===0?-8:8);y=m.y-20+40*f;z=35;}
if(st==='uv'){const m=L.uv[l.stages[1].machine],f=this.progress(l.stages[1],this.time);x=m.x-38+76*f;y=m.y;z=29;}
if(st==='buffer'){
 const a=L.injection[l.stages[0].machine],b=L.uv[l.stages[1].machine];
 const f=Math.max(0,Math.min(1,(this.time-l.stages[0].end)/(l.ready-l.stages[0].end||1)));
 // Visual route during the existing wait interval, not distance-calibrated transport.
 const path=[[a.x,a.y,35],[a.x,0,16],[b.x-55,0,16],[b.x-55,b.y,16]];
 const lengths=path.slice(1).map((q,i)=>Math.hypot(q[0]-path[i][0],q[1]-path[i][1],q[2]-path[i][2]));let d=f*lengths.reduce((a,b)=>a+b,0),k=0;
 while(k<lengths.length-1&&d>lengths[k])d-=lengths[k++];const u=lengths[k]?d/lengths[k]:0;[x,y,z]=path[k].map((v,j)=>v+(path[k+1][j]-v)*u);
 ctx.beginPath();path.forEach((q,i)=>{const v=this.project(...q);i?ctx.lineTo(...v):ctx.moveTo(...v)});ctx.strokeStyle=lotColor(l)+'70';ctx.lineWidth=1.5;ctx.setLineDash([4,5]);ctx.stroke();ctx.setLineDash([]);
}
if(st==='uvQueue'){const m=L.uv[l.stages[1].machine];x=m.x-55;y=m.y+(n%3-1)*7;}
if(st==='packQueue'){x=230+(n%4)*11;y=80+Math.floor(n/4)*10;}
if(st==='pack'){const f=this.progress(l.stages[2],this.time);x=300;y=90+110*f;z=13;}
if(st==='done'){x=270+(n%5)*12;y=200+Math.floor(n/5)*11;}
items.push({x,y,z,c:lotColor(l),moving:['injection','buffer','uv','pack'].includes(st)});}
for(const q of items){if(q.moving){const v=this.project(q.x,q.y,q.z+8);ctx.beginPath();ctx.arc(v[0],v[1],8,0,Math.PI*2);ctx.fillStyle='#ffffffb0';ctx.fill();}this.box(q.x,q.y,q.z,q.moving?13:9,q.moving?13:9,q.moving?12:9,q.c);}
for(const m of this.presses){
 if(this.time<m.spec.downUntil){
  this.stopBadge(m,downMachines.has(m.index));
  this.text(String(m.number).padStart(2,'0'),m.x,m.y,16,9,'#303a34');
 }
}
this.text('INPUT',-435,15,0,10);this.text('조립 공장으로 공급',300,268,0,11);

}}
window.FlowScene=Scene;window.FlowColors=colors;
})();
