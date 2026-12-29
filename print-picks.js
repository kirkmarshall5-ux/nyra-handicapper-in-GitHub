// Read-only print view of existing forecasts. No scoring changes.
import {buildRaceDashboard,selectMorningLineProvider,combinedValidationForDashboard,sharedRaceOrder,combinedSupportNote,combinedWagerOptions,ftsResearchLine} from './race-day-dashboard.js?v=20261229-independent-wagers';
import {rankCA2,rankCA2Validated} from './ca2-raceday.js';
import {pairedRace,cardProvider,hasMatchingDrfRace} from './dual-pp-cards.js?v=20261223-matched-drf';
import {decodeTodayDistance} from './finisher-drf-distance.js';
const ids=['primePower','ca2','combinedValidation','brisResearch','brisContender','morningLine'];
const labels={primePower:'Prime Power',ca2:'CA-2',combinedValidation:'Combined (Validation Needed)',brisResearch:'Brisnet-RR',brisContender:'Brisnet Contender',drfV44c:'DRF V4.4c',morningLine:'M/L'};
const key=h=>String(h.name||'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function printableRace(d,anchor,notes='',preview={}){
 const ca=preview.ca2??{decision:'PASS',order:[],reason:'Matching Brisnet PP required'},combo=preview.combined??{decision:'PASS',order:[],reason:'Matching Brisnet PP required'};
 const order=sharedRaceOrder(d,combo,ca);
 const pp=d.field.map(h=>{const value=d.prime_power?.[key(h)]||'',m=value.match(/^(\d+(?:\.\d+)?)\s*\((\d+)/);return {...h,value,score:m?+m[1]:d.prime_power_numeric?.[key(h)],printedRank:m?+m[2]:null};}).filter(h=>Number.isFinite(h.score)).sort((a,b)=>b.score-a.score||a.printedRank-b.printedRank).map((h,i)=>({...h,rank:h.printedRank??i+1}));
 const fromOrder=(m,decision)=>({decision:m.decision,available:m.decision===decision,reason:m.reason,rankings:m.decision===decision?(m.order||[]).flatMap((n,i)=>{const h=d.field.find(x=>String(x.n)===String(n));return h?[{...h,rank:i+1}]:[]}):[]});
 const raceIds=[...ids.slice(0,-1),...(preview.drfLoaded?['drfV44c']:[]),'morningLine'];
 const columns=raceIds.map(id=>{const m=id==='primePower'?{rankings:pp,available:!!pp.length,decision:'REFERENCE'}:id==='ca2'?fromOrder(ca,'RATEABLE'):id==='combinedValidation'?fromOrder(combo,'VALIDATION_NEEDED'):id==='morningLine'?d.morning_line:d.models.find(m=>m.id===id);return {...m,id,label:labels[id],nameOnly:(m?.rankings||[]).some(h=>!h.n),rankings:m?.rankings||[],picks:(m?.rankings||[]).map(h=>String(h.n||h.name))};});
 const rows=order.rows.map(h=>({...h,displayRank:order.ranks.get(key(h))??null,primePower:d.prime_power?.[key(h)]||null,ranks:Object.fromEntries(columns.slice(1).map(c=>[c.id,c.rankings.find(x=>key(x)===key(h))?.rank??null]))}));
 const fts=d.field.filter(h=>d.fts_research?.[key(h)]).map(h=>({...h,evidence:d.fts_research[key(h)]}));
 const dist=Number.isFinite(anchor.distance_furlongs)?anchor.distance_furlongs:decodeTodayDistance(anchor.conditions?.primaryDistanceLine||anchor.header||anchor.dist).furlongs;
 return {race:anchor.race,surface:anchor.surface,distance:Number.isFinite(dist)?dist+' furlongs':anchor.dist||'Distance unverified',going:anchor.going||null,post:anchor.post||null,columns,rows,fts,orderSource:order.id,orderLabel:order.label,orderFallbackReason:order.fallbackReason,support:combinedSupportNote(combo,d,ca)+(combo.rule?.winner==='RR'&&preview.history?' | '+preview.history:''),comboWagers:combinedWagerOptions(combo,d.field.map(h=>h.n)),notes:String(notes),scratches:[...new Set([...(anchor.horses||[]).filter(h=>h.odds==='SCR').map(h=>String(h.n||h.name)),...(anchor.predeclared_scratches||[]).map(h=>String(h.program||h.name))])],conditional:(anchor.horses||[]).filter(h=>h.odds!=='SCR'&&['AE','ALSO_ELIGIBLE','MTO'].includes(h.entry_status)&&h.included_in_frozen_field!==true).map(h=>String(h.n||h.name))};
}
export function buildPicksSheet({cards,card,currentRace=null,currentDashboard=null,supportHistory=null,notes={},now=new Date().toISOString()},ranker){
 if(!card?.id||!card?.date||!card?.track||!Object.keys(card.races||{}).length)throw Error('Load a dated PP card before printing.');
 const provider=cardProvider(card),sources={...cards,[provider]:structuredClone(card)};
 if(currentRace&&Number.isInteger(Number(currentRace.race)))sources[provider].races[currentRace.race]=structuredClone(currentRace);
 const races=Object.keys(card.races).sort((a,b)=>Number(a)-Number(b)).map(k=>{const anchor=sources[provider].races[k],paired=Object.fromEntries(['BRISNET','DRF'].map(p=>[p,pairedRace(sources,p,anchor)])),morningLineProvider=selectMorningLineProvider({anchor,sources:paired,preferredProvider:provider,importedAt:Object.fromEntries(Object.entries(sources).map(([p,c])=>[p,c.imported_at]))});const d=currentDashboard&&Number(currentRace?.race)===Number(k)?{...currentDashboard}:buildRaceDashboard({anchor,sources:paired,morningLineProvider},ranker),bris=paired.BRISNET.race;d.race={...d.race,cancelled:!!anchor.equibase_cancelled,distance_furlongs:anchor.distance_furlongs??null};let ca2={decision:'PASS',reason:'Matching Brisnet PP required',order:[]},validationCA2=ca2;if(bris&&d.models.find(m=>m.id==='brisResearch')?.available){try{ca2=rankCA2(bris,bris.date||card.date);}catch{}try{validationCA2=rankCA2Validated(bris,bris.date||card.date);}catch{}}const combined=combinedValidationForDashboard(d,bris,validationCA2);const history=combined.rule?.winner==='RR'&&supportHistory?supportHistory(d):null;return printableRace(d,anchor,notes[k]||'',{ca2,combined,drfLoaded:hasMatchingDrfRace(sources,anchor),history});});
 return {track:card.track,date:card.date,generatedAt:now,sourceProvider:provider,races,bettingEnabled:false};
}
// Retained as an API for existing research callers; never rendered on the printout.
export function paperWagers(picks){return {win:picks[0]||'Unavailable',exacta:picks.length>=2?`${picks[0]}-${picks[1]}, ${picks[1]}-${picks[0]}`:'Unavailable',trifecta:picks.length>=3?picks.slice(0,3).join('-')+' box':'Unavailable'};}
const ascii=s=>String(s??'').normalize('NFKD').replace(/[‘’]/g,"'").replace(/[–—]/g,'-').replace(/·/g,' | ').replace(/[^\x20-\x7e→]/g,'?');
const escape=s=>ascii(s).replace(/([\\()])/g,'\\$1');
const advances=[278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

const width=(s,size)=>[...ascii(s)].reduce((n,c)=>n+(c==='→'?987:advances[c.charCodeAt(0)-32]||556),0)*size/1000;
function wrap(s,max,size){const out=[];let line='';for(const word of ascii(s).split(/\s+/)){if(width((line?line+' ':'')+word,size)>max&&line){out.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)out.push(line);return out.length?out:[''];}
function planLine(label,plan){
 const p=plan||{tickets:[],total:0,reason:'Unavailable'};
 return label+': '+(p.tickets.length?p.tickets.map(t=>t.label.replace(/^Exacta #?(\d+[A-Z]?)\s*(?:→|>)\s*#?(\d+[A-Z]?)$/,'Exacta #$1 → #$2')+' $'+t.amount.toFixed(2)).join(' | ')+' | Total $'+p.total.toFixed(2):'PASS — '+(p.reason||'Unavailable'));
}
function raceLayout(r){
 const bodySize=8.5,lineHeight=10,headerHeight=30,rowHeight=12;
 const rows=(r.rows||[]).map(h=>({h,lines:wrap((h.n?'#'+h.n+' ':'')+h.name,145,bodySize)}));
 const tableHeight=headerHeight+rows.reduce((s,x)=>s+Math.max(rowHeight,x.lines.length*lineHeight+2),0);
 const notes=[];
 if(r.orderFallbackReason)notes.push({label:'Order fallback: ',value:r.orderFallbackReason});
 for(const f of r.fts||[])notes.push({label:'FTS '+(f.n?'#'+f.n+' ':'')+f.name+': ',value:ftsResearchLine(f.evidence)});
 notes.push({label:'Combined model support: ',value:r.support||'Unavailable'});
 const wagers=r.comboWagers;
 if(wagers?.decision==='VALIDATION_NEEDED')for(const option of wagers.options)notes.push({label:'',value:planLine(option.name,option)});
 else notes.push({label:'',value:planLine('Combined wagers', {tickets:[],reason:wagers?.reason||'Unavailable'})});
 notes.push({label:'Notes: ',value:r.notes||''});
 const noteRows=notes.map(n=>wrap(n.label+n.value,548,8));
 const noteHeight=noteRows.reduce((n,lines)=>n+lines.length*10+4,0);
 return {rows,tableHeight,rowHeight,bodySize,lineHeight,headerHeight,noteRows,height:28+tableHeight+noteHeight};
}
// Keep whole races together, using additional US-letter pages rather than truncating or shrinking the card.
export function picksPdf(sheet){
 const layouts=sheet.races.map(r=>({r,l:raceLayout(r)})),groups=[];let current=[],height=0;
 for(const item of layouts){if(current.length&&height+item.l.height>660){groups.push(current);current=[];height=0;}current.push(item);height+=item.l.height;}
 if(current.length)groups.push(current);if(!groups.length)groups.push([]);
 const pages=[];
 for(let pageIndex=0;pageIndex<groups.length;pageIndex++){
  // Helvetica does not encode Unicode arrows. Use the PDF standard Symbol font
  // (arrowright = octal 256), keeping the PDF stream ASCII and offsets exact.
  const commands=[],text=(x,y,s,size=8,bold=false)=>{
   const font=bold?'F2':'F1',parts=ascii(s).split('→');
   const runs=parts.map(part=>`(${escape(part)}) Tj`).join(` /F3 ${size} Tf (\\256) Tj /${font} ${size} Tf `);
   commands.push(`BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm ${runs} ET`);
  },line=(x,y,x2,y2)=>commands.push(`0.76 G 0.35 w ${x} ${y} m ${x2} ${y2} l S 0 G`);
  text(30,757,'Race Day Handicapper',18,true);text(30,738,sheet.track+' - '+sheet.date,10,true);text(414,757,'SELECTIONS / '+(pageIndex+1)+' OF '+groups.length,8,true);
  const stamp=new Date(sheet.generatedAt).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  text(30,723,(sheet.previewLabel?sheet.previewLabel+' | ':'')+'Updated '+stamp+' ET',7.4);line(30,714,582,714);
  const group=groups[pageIndex],natural=group.reduce((n,x)=>n+x.l.height,0),scale=Math.min(1,660/Math.max(1,natural));
  commands.push(`q ${scale} 0 0 ${scale} ${(612-552*scale)/2} 704 cm`);let y=0;
  for(const {r,l} of group){
   const raceIds=r.columns?.map(c=>c.id)||ids,headerMap={primePower:['Prime','Power'],ca2:['CA-2'],combinedValidation:['Combo','Validation'],brisResearch:['Brisnet','RR'],brisContender:['Brisnet','Contender'],drfV44c:['DRF','V4.4c'],morningLine:['M/L','Rank']};
   const colWidth=376/raceIds.length,xs=[0,27,...raceIds.map((_,i)=>176+i*colWidth)],cw=[27,149,...raceIds.map(()=>colWidth)],headers=[['Rank'],['Horse # / Name'],...raceIds.map(id=>headerMap[id]||[id])];
   text(0,y,'RACE '+r.race,10,true);text(57,y,[r.distance,r.surface,r.going].filter(Boolean).join(' - '),8);text(360,y,'Order: '+(r.orderLabel||'Program number'),8,true);
   const top=y-8,bottom=top-l.tableHeight,sourceIndex=raceIds.indexOf(r.orderSource)+2;
   if(sourceIndex>=2)commands.push(`0.98 0.97 0.93 rg ${xs[sourceIndex]} ${bottom} ${cw[sourceIndex]} ${l.tableHeight} re f 0 g`);
   headers.forEach((a,i)=>{a.forEach((s,j)=>{const size=Math.min(7.7,7.7*(cw[i]-6)/Math.max(1,width(s,7.7)));text(xs[i]+(i===1?3:Math.max(3,(cw[i]-width(s,size))/2)),top-9-j*8,s,size,true);});if(i>=2){const c=r.columns?.[i-2];if(c?.decision==='PASS'||!c?.available)text(xs[i]+3,top-25,c?.decision==='PASS'?'PASS':'Unavailable',6.7);}});
   let ry=top-l.headerHeight;line(0,ry,552,ry);
   for(const row of l.rows){const h=row.h,hh=Math.max(l.rowHeight,row.lines.length*l.lineHeight+2);text(5,ry-9,h.displayRank??'-',9,true);row.lines.forEach((s,j)=>text(30,ry-9-j*l.lineHeight,s,l.bodySize));
    const cells=raceIds.map(id=>id==='primePower'?h.primePower||'-':h.ranks[id]??'-');cells.forEach((v,i)=>{const size=Math.min(8.5,8.5*(cw[i+2]-6)/Math.max(1,width(v,8.5)));text(xs[i+2]+Math.max(3,(cw[i+2]-width(v,size))/2),ry-9,v,size,i+2===sourceIndex);});ry-=hh;line(0,ry,552,ry);
   }
   if(sourceIndex>=2)commands.push(`0.5 0.43 0.24 RG 1 w ${xs[sourceIndex]} ${bottom} ${cw[sourceIndex]} ${l.tableHeight} re S 0 G`);
   let fy=bottom-12;for(const lines of l.noteRows){for(const s of lines){text(0,fy,s,8);fy-=10;}fy-=4;}
   y-=l.height;
  }commands.push('Q');
  text(30,31,'All available rankings. Prime Power as printed. FTS evidence does not change model ranks.',7);
  text(30,20,'Static snapshot - reprint after scratches or race changes. PASS remains PASS.',7);
  pages.push(commands.join('\n'));
 }
 const objects=[null,'<< /Type /Catalog /Pages 2 0 R >>',null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>','<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>'],kids=[];
 for(const content of pages){const id=objects.length;kids.push(`${id} 0 R`);objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${id+1} 0 R >>`);objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);}
 objects[2]=`<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(' ')}] >>`;let pdf='%PDF-1.4\n',offsets=[0];for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=`${i} 0 obj\n${objects[i]}\nendobj\n`;}const offset=pdf.length;pdf+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`;return new TextEncoder().encode(pdf);
}

export function createPicksPreview({getSheet,open=()=>window.open('','_blank')}={}){
 let preview=null,url=null,signature=null;
 const refresh=()=>{
  if(!preview||preview.closed){preview=null;return false;}
  const sheet=getSheet(),key=JSON.stringify({...sheet,generatedAt:null});if(key===signature)return true;
  const next=URL.createObjectURL(new Blob([picksPdf(sheet)],{type:'application/pdf'}));
  try{preview.location.replace(next);}catch(e){URL.revokeObjectURL(next);throw e;}
  const old=url;url=next;signature=key;if(old)setTimeout(()=>URL.revokeObjectURL(old),60000);return true;
 };
 return {show(){getSheet();if(!preview||preview.closed){preview=open();signature=null;}if(!preview)throw Error('Allow pop-ups for this site, then press Print Picks again.');refresh();return true;},refresh};
}
