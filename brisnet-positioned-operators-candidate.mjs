// Verified extraction candidate from explicit, individually positioned PDF text operators.
// Do not infer field size from a comment or require unused call margins.
const clean=s=>String(s??'').trim();
const near=(a,b,t=.12)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
const ends=[321,335,350,366,608];
const identity=m=>m?.length===6&&near(m[0],1,.001)&&near(m[1],0,.001)&&near(m[2],0,.001)&&near(m[3],1,.001);
export function collectPrintedIntegers(operatorList, OPS){
 const output=[], stack=[]; let graphics={simple:true,scale:100,spacing:0,word:0,rise:0},block=null;
 for(let i=0;i<operatorList.fnArray.length;i++){
  const op=operatorList.fnArray[i],a=operatorList.argsArray[i]??[];
  if(op===OPS.save){stack.push({...graphics});continue;}
  if(op===OPS.restore){graphics=stack.pop()??{simple:false};block=null;continue;}
  if(op===OPS.transform){graphics.simple=false;continue;}
  if(op===OPS.setHScale){graphics.scale=a[0];continue;}
  if(op===OPS.setCharSpacing){graphics.spacing=a[0];continue;}
  if(op===OPS.setWordSpacing){graphics.word=a[0];continue;}
  if(op===OPS.setTextRise){graphics.rise=a[0];continue;}
  if(op===OPS.beginText){block={matrix:null,size:null,used:false};continue;}
  if(op===OPS.endText){block=null;continue;}
  if(!block)continue;
  // PDF.js 4.10.38 emits the six values directly; 5.6.205 wraps a Float32Array.
  if(op===OPS.setTextMatrix){const m=a.length===6?a:a[0];block.matrix=identity(m)?Array.from(m):null;block.used=false;continue;}
  if([OPS.moveText,OPS.setLeadingMoveText,OPS.nextLine].includes(op)){block.matrix=null;continue;}
  if(op===OPS.setFont){block.size=a[1];continue;}
  if(op!==OPS.showText)continue;
  const m=block.matrix,started=block.used;block.used=true;
  if(started||!m||!graphics.simple||graphics.scale!==100||graphics.spacing!==0||graphics.word!==0||graphics.rise!==0||!near(block.size,8,.001))continue;
  const gs=a[0];
  if(!Array.isArray(gs)||!gs.length||gs.length>2||gs.some(g=>typeof g!=='object'||!g||!/^\d$/.test(g.unicode)||!near(g.width,395,.001)||g.isInFont!==true))continue;
  const str=gs.map(g=>g.unicode).join(''),x=m[4],y=m[5],end=x+gs.length*3.16;
  const column=ends.findIndex(v=>near(end,v));
  if(column<0)continue;
  output.push({str,x,y,end,column,operator:i});
 }
 return output;
}
export function extractOperatorCalls(integers,row,heading){
 const labels=['1C','2C','Str','Fin','JOCKEY'],anchors=[317,332.96,347.55,362.12,378];
 if(!labels.every((label,i)=>{const hits=(heading?.items??[]).filter(h=>clean(h.str)===label);return hits.length===1&&near(hits[0].x,anchors[i],2);}))return null;
 if(!Number.isFinite(row?.y))return null;
 const by=ends.map((_,k)=>integers.filter(o=>o.column===k&&near(o.y,row.y,.15)));
 if([0,2,3,4].some(k=>by[k].length!==1))return null;
 const field=Number(by[4][0].str);
 if(field<2||![0,2,3].every(k=>+by[k][0].str>=1&&+by[k][0].str<=field))return null;
 const second=by[1].length===1&&+by[1][0].str>=1&&+by[1][0].str<=field?+by[1][0].str:null;
 return {status:'OPERATOR_CALLS_VERIFIED',rowKey:callEvidenceKey(row.pageNumber,row.y,row.text),positions:[+by[0][0].str,second,+by[2][0].str,+by[3][0].str],fieldSize:field,proof:{first:by[0][0],second:second===null?null:by[1][0],stretch:by[2][0],finish:by[3][0],field:by[4][0]}};
}

// Shared PDF loader hook. The numeric codes are from the pinned PDF.js 4.10.38
// OPS export; callers with the actual module should pass its OPS explicitly.
// Never attach this evidence to Ultimate or DRF pages.
export const PINNED_PDFJS_OPS=Object.freeze({save:10,restore:11,transform:12,setHScale:35,setCharSpacing:33,setWordSpacing:34,setTextRise:39,beginText:31,endText:32,setTextMatrix:42,moveText:40,setLeadingMoveText:41,nextLine:43,setFont:37,showText:44});
export function premiumPrintedIntegers(items,operators,ops=PINNED_PDFJS_OPS){
 if(!/Premium Plus PP'?s/i.test((items??[]).map(i=>i.str??'').join(' ')))return undefined;
 if(!operators?.fnArray||!operators?.argsArray)return undefined;
 return collectPrintedIntegers(operators,ops);
}

// Bind the compact stored proof to the original reconstructed source row.
// This is a consistency check, not a signature or authentication mechanism.
export function callEvidenceKey(page,y,text){
 const s=JSON.stringify([page,y,String(text??'')]);let hash=2166136261;
 for(let i=0;i<s.length;i++)hash=Math.imul(hash^s.charCodeAt(i),16777619);
 return (hash>>>0).toString(36);
}
