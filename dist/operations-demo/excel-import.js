(function(root){
'use strict';
const headers=['FACTORY','LINE_NAME','ASY_YMD','LOT_NO','PO_NO','GAC','STYLE_CD','MODEL_CD','MODEL_NAME','QTY','SIZE_CD','BUY_DATE'];
function parse(workbook,XLSX){
 const main=workbook.Sheets.Sheet1||workbook.Sheets[workbook.SheetNames[0]];
 const rows=XLSX.utils.sheet_to_json(main,{header:1,raw:true,defval:null});
 if(!headers.every((h,i)=>rows[0]?.[i]===h))throw Error('원본 수요 엑셀의 12개 열 이름과 순서를 확인하세요.');
 if(!workbook.Sheets.ProcessMapping)throw Error('금형·색상 정보가 있는 ProcessMapping 보조 시트가 필요합니다.');
 const mapping=new Map();
 for(const r of XLSX.utils.sheet_to_json(workbook.Sheets.ProcessMapping,{defval:''})){
  if(['STYLE_CD','SFG','MOLD','MATERIAL','COLOR'].some(k=>!String(r[k]??'').trim()))throw Error('ProcessMapping의 스타일·부품·금형·재질·색상을 확인하세요.');
  if(/\(II0[23]\)|\b(?:TOE|HEEL)\b/i.test(r.SFG))continue;
  const key=String(r.STYLE_CD);if(!mapping.has(key))mapping.set(key,[]);
  const list=mapping.get(key);if(list.some(c=>c.SFG===r.SFG&&c.MOLD===r.MOLD))throw Error('ProcessMapping에 중복 부품 매핑이 있습니다.');list.push(r);
 }
 function date(v){
  if(v instanceof Date&&!isNaN(v))return v.toISOString().slice(0,10);
  if(typeof v==='number'){const d=XLSX.SSF.parse_date_code(v);if(d)return `${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`;}
  if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(v))return v.slice(0,10);
  throw Error('ASY_YMD를 유효한 엑셀 날짜로 입력하세요.');
 }
 const groups=new Map();let rowCount=0,customerQty=0;
 for(let i=1;i<rows.length;i++){
  const r=rows[i];if(r.every(v=>v===null||v===''))continue;
  const assembly=date(r[2]);const style=String(r[6]??'');
  if(!mapping.has(style))throw Error(`${i+1}행 ${style}: 생산할 IP 부품 매핑이 없습니다.`);
  if(!Number.isInteger(r[9])||r[9]<=0||r[10]===null||r[10]==='')throw Error(`${i+1}행 수량·사이즈를 확인하세요.`);
  const key=JSON.stringify([r[0],r[3],r[4],style,assembly]);
  if(!groups.has(key))groups.set(key,{first:r,assembly,qty:0,sizes:new Map(),sourceRows:[]});
  const g=groups.get(key);g.qty+=r[9];const size=String(r[10]);g.sizes.set(size,(g.sizes.get(size)||0)+r[9]);g.sourceRows.push(i+1);rowCount++;customerQty+=r[9];
 }
 if(!groups.size)throw Error('수요 데이터가 없습니다.');
 const dates=[...groups.values()].map(g=>g.assembly).sort();const start=new Date(dates[0]+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
 const end=new Date(+start+7*86400000),release=start.toISOString().slice(0,10)+'T00:00',due=end.toISOString().slice(0,10)+'T00:00';
 if(dates.at(-1)>=due.slice(0,10))throw Error('하나의 월요일~일요일 주간 수요만 넣어 주세요.');
 const plan=[];let n=0;
 for(const g of groups.values()){
  n++;const r=g.first,style=String(r[6]),parentId=`order-${n}`;
  mapping.get(style).forEach((c,j)=>plan.push({id:`${parentId}-part-${j+1}`,parentId,name:`${style} / PO ${r[4]} / ${c.SFG}`,style,po:String(r[4]),lot:String(r[3]),model:String(r[7]),qty:g.qty,release,due,assemblyDate:g.assembly,sourceRows:g.sourceRows,colorIndex:n-1,sfg:c.SFG,mold:String(c.MOLD),material:String(c.MATERIAL),color:String(c.COLOR),colorKey:`${c.MATERIAL}|${c.COLOR}`,colorName:String(c.COLOR_NAME||c.COLOR),batches:[...g.sizes].map(([size,qty])=>({size:'SHOE:'+size,qty}))}));
 }
 if(plan.length>1000)throw Error('부품별 생산 작업은 최대 1,000건입니다.');
 return {mode:'full',plan,moldSizeBasis:'distinct-shoe-size',sourceFormat:'excel',rowCount,customerQty,parentOrderCount:groups.size};
}
const api={parse};if(typeof module!=='undefined')module.exports=api;else root.ExcelPlanImport=api;
})(typeof globalThis!=='undefined'?globalThis:this);
