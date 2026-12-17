import {trackKey} from './historical-track-identity.js';
import {inventoryTrackLabel} from './historical-track-identity.js';
import {parsePPCard} from './pp-format-router.js?v=20261115-beyer';
import {parseEquibaseResults} from './equibase-results-parser.js';
import {pairHistoricalCards} from './historical-batch-pairing.js';
import {reconcileBatchPair} from './historical-batch-reconcile.js?v=20261207-adaptive';
import {evaluateHistoricalBatch} from './historical-batch.js?v=20261207-adaptive';
import {STRATEGIES} from './historical-results.js?v=20261207-adaptive';
import {readEvidence,readConflictSummary,migrateLegacyEvidence,appendEvidence,downloadEvidenceData,readPendingCharts,appendPendingCharts,importEvidenceData} from './historical-evidence-storage.js';
import {mergeEvidence} from './historical-archive-evidence.js';
// Validate legacy migration once per page lifetime; subsequent inventory reads
// use the committed evidence store, not the full merge/validation engine.
let initialMigration=null;
const readArchive=async()=>{
 if(!initialMigration)initialMigration=migrateLegacyEvidence().catch(error=>{initialMigration=null;throw error;});
 await initialMigration;
 return readEvidence();
};
const hash=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).map(b=>b.toString(16).padStart(2,'0')).join('');
export function initHistoricalBatch(root,pdfPages){
 const panel=document.createElement('section');panel.className='card span12';
 panel.innerHTML='<h2>Add Historical Files</h2><p><a class="tab" href="./historical-database-management.html">Historical Database Management</a> <a class="tab" href="./historical-roi-simulator.html">Historical Research &amp; ROI Simulator</a></p><p>Step 1: Select PP PDFs, Equibase result PDFs, or both. Step 2: Process selected files. Step 3: Review the batch and save it to the database. Unmatched charts are retained; PP-only races await official results.</p><label>PP files (Brisnet or DRF) <input data-pp type="file" multiple accept=".pdf,application/pdf"></label><label>Equibase charts (result PDFs) <input data-chart type="file" multiple accept=".pdf,application/pdf"></label><label>Strategy <select data-strategy></select></label><button data-run type="button">2. Process selected files</button><button data-recover type="button">Preview retained chart recovery</button><button data-append type="button">3. Save batch to database</button><button data-save type="button" disabled>Download batch JSON</button><label>Reopen batch <input data-open type="file" accept=".json,application/json"></label><p data-status role="status" aria-live="polite"></p><div data-report></div><hr><h3>Historical database</h3><p data-archive-status role="status"></p><label>Database coverage <select data-coverage-track></select></label><div data-coverage></div><label>Import saved history <input data-archive-import type="file" multiple accept=".json,application/json"></label><button data-archive-export type="button">Export database backup</button><button data-archive-open type="button">Open Historical Research &amp; ROI Simulator</button>';
 root.prepend(panel);const el=k=>panel.querySelector('[data-'+k+']'),status=s=>el('status').textContent=s;
 const styles=document.createElement('style');styles.textContent='.historical-batch-actions button{min-height:44px;margin:4px 6px 4px 0;padding:10px 14px;font-weight:600;border-radius:6px}.historical-batch-actions button[data-run]:not(:disabled){background:#285b9b;color:#fff;border:1px solid #285b9b}.historical-batch-actions button[data-append]:not(:disabled){background:#23764b;color:#fff;border:1px solid #23764b}.historical-batch-actions button:disabled{opacity:.55;cursor:default}.historical-batch-actions [data-status]{font-weight:600;min-height:1.5em;overflow-wrap:anywhere}.historical-batch-actions details summary{cursor:pointer;padding:8px 0}';panel.classList.add('historical-batch-actions');panel.prepend(styles);
 el('append').disabled=true;
 for(const [id,s] of Object.entries(STRATEGIES))el('strategy').add(new Option(s.label,id));
 let cards=[],issues=[],result=null,busy=false;
 const archiveStatus=s=>el('archive-status').textContent=s;
 let coverageCards=[],coverageCharts=[],conflictSummary=null;
 function renderCoverage(){
  const select=el('coverage-track'),track=select.value,subset=coverageCards.filter(c=>!track||c.snapshot.track===track),out=el('coverage');out.replaceChildren();
  const add=(tag,value,parent=out)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;};
  if(new URLSearchParams(location.search).get('ca2')==='test'){
   const details=add('details','');
   add('summary','CA-2 Key 3 — retrospective research',details);
   const button=add('button','Calculate Key 3 results',details);button.type='button';
   const output=add('div','Results are calculated on request from frozen CA-2 evidence only.',details);
   button.addEventListener('click',async()=>{
    button.disabled=true;output.textContent='Calculating…';
    try{
     const {evaluateKey3Archive}=await import('./ca2-key3-archive.js');
     const {summary:s,pending}=evaluateKey3Archive(subset);
     output.replaceChildren();
     const money=n=>'
   const details=add('details','');
   add('summary','Database-wide conflicts: '+conflictSummary.uniqueRaces+' races · '+conflictSummary.notices+' notices',details);
   for(const item of conflictSummary.byType)add('div',item.type.replaceAll('_',' ')+' · '+item.races+' races',details);
   for(const item of conflictSummary.races){
    let label=item.race;try{label=JSON.parse(item.race).join(' · ');}catch{}
    add('div',label+' · '+item.details.map(d=>d.type.replaceAll('_',' ')+(d.model?' '+d.model+' '+d.version:'')+' ('+d.occurrences+')').join('; '),details);
   }
  }
  const days=new Map();
  for(const c of subset){
   const key=JSON.stringify([c.snapshot.track,c.snapshot.date]);
   if(!days.has(key))days.set(key,{track:c.snapshot.track,date:c.snapshot.date,races:new Set(),official:new Set()});
   const day=days.get(key);
   for(const r of c.snapshot.races){const n=Number(r.race.number);day.races.add(n);if(c.officials?.[r.race.number]?.verified===true)day.official.add(n);}
  }
  const unique=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.track.localeCompare(b.track));
  const races=unique.reduce((n,d)=>n+d.races.size,0),official=unique.reduce((n,d)=>n+d.official.size,0);
  add('p',unique.length+' race days · '+races+' unique races · '+official+' with verified official records · '+(races-official)+' pending · '+subset.length+' evidence records');
  add('p',unique.length?'Coverage: '+unique[0].date+' through '+unique.at(-1).date:'No stored cards for this selection.');
  const details=add('details','');add('summary','Stored race dates ('+unique.length+' race days)',details);
  for(const d of unique)add('div',d.date+' · '+d.track+' · '+d.races.size+' races · '+(d.races.size-d.official.size)+' pending',details);
  const norm=trackKey;
  const retainedByDay=new Map();
  for(const chart of coverageCharts)for(const id of chart.parsed.identities||[]){
   const key=norm(id.track)+'|'+id.date;
   if(!retainedByDay.has(key))retainedByDay.set(key,[]);
   retainedByDay.get(key).push({chart,id});
  }
  const checklist=[['Track','Date','Race','Action','Retained chart files']];
  const pendingDays=unique.filter(d=>d.races.size>d.official.size);
  const needs=add('details','');add('summary','Results needing attention ('+pendingDays.length+' race days)',needs);
  for(const d of pendingDays){
   const retained=retainedByDay.get(norm(d.track)+'|'+d.date)||[];
   const line=add('div',d.date+' · '+inventoryTrackLabel(d.track),needs);
   for(const n of [...d.races].filter(n=>!d.official.has(n)).sort((a,b)=>a-b)){
    const matches=retained.filter(x=>Number(x.id.race)===n);
    const reasons=[...new Set(matches.flatMap(x=>(x.chart.parsed.pending||[]).filter(p=>Number(p.race)===n).map(p=>p.reason)))];
    const readable=matches.some(x=>(x.chart.parsed.races||[]).some(p=>Number(p.race)===n));
    const action=(readable?'Retained official result; reconciliation needed':matches.length?'Retained chart; '+(reasons.join('; ')||'official result unavailable'):retained.length?'Retained chart does not cover this race':'No retained chart; locate Equibase PDF');
    add('div','Race '+n+' · '+action,line);
    checklist.push([inventoryTrackLabel(d.track),d.date,n,action,[...new Set(retained.map(x=>x.chart.file))].join('; ')]);
   }
  }
  const storedDays=new Set(coverageCards.map(c=>norm(c.snapshot.track)+'|'+c.snapshot.date));
  const missing=new Map();
  for(const chart of coverageCharts)for(const id of chart.parsed.identities||[]){
   const key=norm(id.track)+'|'+id.date;
   if((track&&norm(track)!==norm(id.track))||storedDays.has(key))continue;
   missing.set(key,id);
  }
  const awaiting=add('details','');add('summary','Awaiting PPs ('+missing.size+' race days)',awaiting);
  for(const id of [...missing.values()].sort((a,b)=>a.date.localeCompare(b.date)))add('div',id.date+' · '+inventoryTrackLabel(id.track)+' · Equibase retained',awaiting);
  for(const id of missing.values())checklist.push([inventoryTrackLabel(id.track),id.date,'','Locate matching PP PDF',[...new Set((retainedByDay.get(norm(id.track)+'|'+id.date)||[]).map(x=>x.chart.file))].join('; ')]);
  const download=add('button','Download missing-files checklist (CSV)');
  download.type='button';download.disabled=checklist.length===1;
  download.onclick=()=>{
   const cell=v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
   const csv=checklist.map(row=>row.map(cell).join(',')).join('\r\n');
   const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;link.download='NYRA_missing_files_'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  add('p','Missing dates are not counted as losses. Model eligibility is evaluated separately.');
 }
 function setCoverage(a){coverageCards=a;const select=el('coverage-track'),previous=select.value;select.replaceChildren(new Option('All tracks',''));for(const track of [...new Set([...a.map(c=>c.snapshot.track),...coverageCharts.map(c=>c.parsed.identities[0].track)])].sort())select.add(new Option(track,track));if([...select.options].some(o=>o.value===previous))select.value=previous;renderCoverage();}
 el('coverage-track').onchange=renderCoverage;
 let inventoryEpoch=0;
 async function refreshArchive(){const epoch=++inventoryEpoch;try{const a=await readArchive(),charts=await readPendingCharts(),summary=await readConflictSummary();if(epoch!==inventoryEpoch)return;coverageCharts=charts;conflictSummary=summary;setCoverage(a);archiveStatus(a.length+' evidence records stored locally. Export backups regularly.');}catch(e){if(epoch===inventoryEpoch)archiveStatus('Database unavailable: '+e.message);}}
 let visibleRefreshTimer=null;
 const refreshVisible=()=>{
  if(!panel.isConnected||document.hidden||busy)return;
  if(visibleRefreshTimer!==null)clearTimeout(visibleRefreshTimer);
  visibleRefreshTimer=setTimeout(()=>{visibleRefreshTimer=null;if(panel.isConnected&&!document.hidden&&!busy)void refreshArchive();},100);
 };
 window.addEventListener('historical-evidence-changed',refreshVisible);
 window.addEventListener('pageshow',refreshVisible);
 window.addEventListener('focus',refreshVisible);
 document.addEventListener('visibilitychange',refreshVisible);
 async function archiveAdd(incoming,{rejectNewConflicts=false}={}){++inventoryEpoch;await migrateLegacyEvidence();const r=await appendEvidence(incoming,{rejectNewConflicts});coverageCharts=await readPendingCharts();setCoverage(r.records);archiveStatus(r.records.length+' evidence records stored; '+r.conflicts.length+' conflicts retained without overwrite.');return {before:r.previousRecordCount,after:r.records.length};}
 el('append').onclick=async()=>{if(busy||!cards.length)return;lock(true);status('Saving batch to database…');try{await new Promise(resolve=>setTimeout(resolve,0));const saved=await archiveAdd(cards,{rejectNewConflicts:recoveryPreview});status('Batch saved successfully. Evidence records: '+saved.before+' → '+saved.after+' ('+(saved.after-saved.before)+' added). '+(saved.after===saved.before?'No new evidence records. ':'')+el('archive-status').textContent);}catch(e){archiveStatus(e.message);status('Database save could not be confirmed: '+e.message);}finally{lock(false);}};
 el('archive-import').onchange=async()=>{if(busy)return;lock(true);try{const incoming=[];for(const f of el('archive-import').files){const v=JSON.parse(await f.text());if(['nyra-historical-batch-v1','nyra-historical-archive-v1'].includes(v.schema)&&Array.isArray(v.cards))incoming.push(...v.cards);else if(v.schema==='nyra-historical-archive-evidence-v1'&&Array.isArray(v.records)){await importEvidenceData(v);}else if(v.snapshot&&v.officials)incoming.push({snapshot:v.snapshot,officials:v.officials,...(v.pendingInputs?{pendingInputs:v.pendingInputs}:{})});else throw Error('Unsupported historical backup: '+f.name);}await archiveAdd(incoming);}catch(e){archiveStatus(e.message);}finally{el('archive-import').value='';lock(false);}};
 el('archive-export').onclick=async()=>{if(busy)return;lock(true);try{await migrateLegacyEvidence();const a=await downloadEvidenceData(),url=URL.createObjectURL(new Blob([JSON.stringify(a,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='Historical_Archive_'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){archiveStatus(e.message);}finally{lock(false);}};
 el('archive-open').onclick=async()=>{if(busy)return;lock(true);try{await migrateLegacyEvidence();location.href='./historical-roi-simulator.html';}catch(e){archiveStatus(e.message);lock(false);}};
 refreshArchive();
 function render(){
  result=cards.length?{...evaluateHistoricalBatch(cards,el('strategy').value),importIssues:issues}:null;
  const report=el('report');report.replaceChildren();
  const add=(tag,value,parent=report)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;};
  if(result){
   add('p',result.cards.length+' cards evaluated. '+result.notice);
   const wrap=add('div','');wrap.style.overflowX='auto';const table=add('table','',wrap),head=add('tr','',table);
   for(const h of ['Model','Races','Winners','Exact #2','Exactas','Stake','Return','ROI','Drawdown','No-return streak','Median exacta'])add('th',h,head);
   for(const s of result.summary){const row=add('tr','',table);for(const v of [s.label,s.races,s.winners,s.exactSecond,s.exactaHits,s.stake.toFixed(2),s.returned.toFixed(2),s.roi===null?'—':s.roi.toFixed(2)+'%',s.bankroll.maxDrawdown.toFixed(2),s.bankroll.longestNoReturn,s.bankroll.medianExacta??'—'])add('td',String(v),row);}
   for(const g of result.commonComparisons||[]){
    add('h3','RR vs RR Adaptive — common races');
    add('p',g.races+' common eligible races; equal stakes per model.');
    const w=add('div','');w.style.overflowX='auto';const t=add('table','',w),h=add('tr','',t);
    for(const label of ['Model','Races','Wins','Ordered top two','Stake','Return','ROI'])add('th',label,h);
    for(const m of g.summary){const row=add('tr','',t);for(const v of [m.label,m.races,m.winners,m.orderedTopTwo,m.stake.toFixed(2),m.returned.toFixed(2),m.roi==null?'—':m.roi.toFixed(2)+'%'])add('td',String(v),row);}
   }
   add('h3','Exacta payout consistency ($1 basis)');
   const riskWrap=add('div','');riskWrap.style.overflowX='auto';const risk=add('table','',riskWrap),rh=add('tr','',risk);
   for(const h of ['Model','Mean payout','Under $5','$5–9.99','$10–19.99','$20–49.99','$50–99.99','$100+','Longest exacta miss','Longest $20+ drought','Top 3 payout share','Net losing streak'])add('th',h,rh);
   for(const m of result.summary){const b=m.bankroll,row=add('tr','',risk),fmt=n=>n==null?'—':n.toFixed(2);for(const v of [m.label,fmt(b.meanExacta),...b.buckets.map(x=>x.count),b.longestExactaMiss,b.longestGap20,b.topThreeExactaShare==null?'—':fmt(b.topThreeExactaShare)+'%',b.longestNetLoss])add('td',String(v),row);}
   for(const [dimension,groups] of Object.entries(result.breakdowns||{})){
    add('h3','Results by '+dimension);
    const w=add('div','');w.style.overflowX='auto';const t=add('table','',w),h=add('tr','',t);
    for(const label of ['Group','Model','Races','Wins','Exact #2','Exactas','Win ROI','Box ROI','Combined ROI'])add('th',label,h);
    for(const g of groups)for(const m of g.summary){
     const row=add('tr','',t),a=m.byWager.exacta12||{stake:0,returned:0},b=m.byWager.exacta21||{stake:0,returned:0},stake=a.stake+b.stake;
     const fmt=n=>n===null?'—':n.toFixed(2)+'%';
     for(const v of [g.value,m.label,m.races,m.winners,m.exactSecond,m.exactaHits,fmt(m.byWager.win?.roi??null),fmt(stake?100*((a.returned+b.returned)/stake-1):null),fmt(m.roi)])add('td',String(v),row);
    }
   }
  }
  const diagnostics=[...issues,...(result?.pending||[])];
  const waiting=issue=>/^(Official result not yet entered|Chart retained; awaiting matching PP)/i.test(String(issue.reason||''));
  const describe=issue=>{const location=[issue.track,issue.date,issue.race!=null?'Race '+issue.race:null,issue.file,(!issue.track&&!issue.date?issue.identity:null)].filter(Boolean).join(' · ');return (location?location+': ':'')+(issue.reason||'Review required');};
  for(const [label,entries] of [['Import and reconciliation issues',diagnostics.filter(i=>!waiting(i))],['Awaiting PPs or official results',diagnostics.filter(waiting)]]){
   if(!entries.length)continue;
   const section=add('details','');add('summary',label+' ('+entries.length+')',section);
   for(const issue of entries)add('p',describe(issue),section);
   const copy=add('button','Copy '+label.toLowerCase(),section);copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(entries.map(describe).join('\n'));copy.textContent='Copied';}catch{copy.textContent='Copy unavailable; select diagnostic text instead';}};
  }
  el('save').disabled=!result;el('append').disabled=busy||!cards.length;
 }
 function lock(value){busy=value;for(const k of ['pp','chart','strategy','run','recover','open','append','archive-import','archive-export','archive-open'])el(k).disabled=value;el('save').disabled=value||!result;el('append').disabled=value||!cards.length;}
 let recoveryPreview=false;
 async function runBatch(recover=false){
  if(busy)return;const ppFiles=recover?[]:[...el('pp').files],chartFiles=recover?[]:[...el('chart').files];
  if(!recover&&!ppFiles.length&&!chartFiles.length){status('Select PP files, Equibase charts, or both.');return;}
  lock(true);recoveryPreview=recover;cards=[];issues=[];result=null;el('report').replaceChildren();
  try{
   const pps=[],charts=[];
   for(const file of ppFiles){try{status('Reading PP '+file.name);const card=parsePPCard(await pdfPages(file,s=>status(file.name+': '+s)),{sourceName:file.name});card.source_sha256=await hash(file);pps.push({file:file.name,card});}catch(e){issues.push({file:file.name,reason:e.message});}}
   for(const file of chartFiles){try{status('Reading chart '+file.name);const pages=await pdfPages(file,s=>status(file.name+': '+s));let parsed;try{parsed=parseEquibaseResults(pages,{sourceRef:file.name});}catch(error){if(/No readable Equibase race headings/i.test(error.message)){let isPP=false;try{const candidate=parsePPCard(pages,{sourceName:file.name});isPP=Object.keys(candidate?.races||{}).length>0;}catch{}if(isPP)throw Error('This file is a past performance PDF. Select it under PP files, not Equibase charts.');}throw error;}charts.push({file:file.name,parsed,sha256:await hash(file)});}catch(e){issues.push({file:file.name,reason:e.message});}}
   const retained=await readPendingCharts();
   if(recover)charts.push(...retained);
   const normCard=trackKey;
   for(const p of pps){const matching=retained.filter(c=>c.parsed.identities.some(i=>normCard(i.track)===normCard(p.card.track)&&i.date===p.card.date));for(const c of matching){if(!charts.some(x=>x.sha256===c.sha256))charts.push(c);}}
   if(charts.length){
    const stored=await readArchive();
    const norm=trackKey;
    const seenCharts=new Set();
    let recoveryBaseline=null;
    for(const chart of charts){
     const ids=chart.parsed.identities||[],id=ids[0];
     if(!id||ids.some(x=>norm(x.track)!==norm(id.track)||x.date!==id.date)){issues.push({file:chart.file,reason:'Chart must contain one track/date'});continue;}
     if(pps.some(p=>norm(p.card.track)===norm(id.track)&&p.card.date===id.date))continue;
     const identity=JSON.stringify([norm(id.track),id.date]);
     if(seenCharts.has(identity))continue;
     seenCharts.add(identity);
     const group=charts.filter(x=>x.parsed.identities?.some(y=>norm(y.track)===norm(id.track)&&y.date===id.date));
     const candidates=stored.filter(c=>norm(c.snapshot.track)===norm(id.track)&&c.snapshot.date===id.date&&c.pendingInputs?.length);
     const unique=new Map(candidates.map(c=>[JSON.stringify(c.pendingInputs.map(p=>[p.card.source_sha256,p.card.parser_version]).sort()),c.pendingInputs]));
     const verifiedRaces=new Set(stored.filter(c=>norm(c.snapshot.track)===norm(id.track)&&c.snapshot.date===id.date).flatMap(c=>Object.entries(c.officials||{}).filter(([,o])=>o.verified===true).map(([n])=>Number(n))));
     if(recover&&group.every(c=>c.parsed.identities.every(i=>verifiedRaces.has(Number(i.race))))&&!unique.size){issues.push({file:chart.file,identity,reason:'Stored results already verified; retained chart not revalidated without matching PP source. Manual review if results differ.'});continue;}
     if(unique.size!==1){if(!unique.size){if(!recover){await appendPendingCharts(group);await refreshArchive();}issues.push({file:chart.file,identity,reason:'Chart retained; awaiting matching PP'});}else issues.push({file:chart.file,identity,reason:'Multiple pending PP source sets ('+unique.size+'); manual review required'});continue;}
     const paired=pairHistoricalCards([...unique.values()][0],group,{allowPending:true});
     issues.push(...paired.issues);
     for(const pair of paired.pairs){try{const c=reconcileBatchPair(pair,el('strategy').value);issues.push(...c.issues);if(c.snapshot){
      if(recover){
       const sourceKey=x=>JSON.stringify((x.snapshot.sources||[]).map(s=>[s.provider,s.sha256,s.parserVersion]).sort());
       const prior=stored.filter(x=>norm(x.snapshot.track)===norm(c.snapshot.track)&&x.snapshot.date===c.snapshot.date&&sourceKey(x)===sourceKey(c));
       const already=new Set(prior.flatMap(x=>Object.entries(x.officials||{}).filter(([,o])=>o.verified===true).map(([n])=>n)));
       const newlyVerified=Object.entries(c.officials||{}).some(([n,o])=>o.verified===true&&!already.has(n));
       const before=recoveryBaseline??(recoveryBaseline=mergeEvidence(stored,[])),after=mergeEvidence(stored,[c]);
       const existingConflicts=new Set(before.conflicts.map(x=>JSON.stringify(x)));
       const newConflicts=after.conflicts.filter(x=>!existingConflicts.has(JSON.stringify(x)));
       if(newConflicts.length)issues.push({identity:pair.identity,reason:'Recovery conflicts with stored evidence; manual review required',conflicts:newConflicts});
       if(!newlyVerified&&!newConflicts.length){if(!Object.keys(c.officials||{}).length)issues.push({identity:pair.identity,reason:'Recovery produced no verified official races'});continue;}
       if(after.records.length===before.records.length){issues.push({identity:pair.identity,reason:'Recovery produced no new archive record'});continue;}
      }
      cards.push(c);
     }}catch(e){issues.push({identity:pair.identity,reason:e.message});}}
    }
    if(!ppFiles.length){render();status(cards.length+' cards reconciled from retained PPs; '+issues.length+' issues. '+(cards.length?'Review before selecting 3. Save batch to database.':'No batch to save; review diagnostics below.'));return;}
    for(let i=charts.length-1;i>=0;i--){const ids=charts[i].parsed.identities||[];if(ids.length&&!pps.some(p=>ids.some(id=>norm(p.card.track)===norm(id.track)&&p.card.date===id.date)))charts.splice(i,1);}
   }
   const paired=pairHistoricalCards(pps,charts,{allowPending:true});issues.push(...paired.issues);
   for(const [i,pair] of paired.pairs.entries()){status('Scoring card '+(i+1)+' of '+paired.pairs.length);try{const c=reconcileBatchPair(pair,el('strategy').value);issues.push(...c.issues);if(c.snapshot)cards.push(c);}catch(e){issues.push({identity:pair.identity,reason:e.message});}await new Promise(resolve=>setTimeout(resolve,0));}
   render();status(cards.length+' cards evaluated; '+issues.length+' import or reconciliation issues.');
  }catch(e){status(e.message);}finally{lock(false);}
 }
 el('run').onclick=()=>runBatch(false);
 el('recover').onclick=()=>runBatch(true);
 el('strategy').onchange=()=>{if(!busy)render();};
 el('save').onclick=()=>{if(!result||busy)return;const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Historical_Batch_'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 el('open').onchange=async()=>{const file=el('open').files[0];if(!file||busy)return;lock(true);try{const v=JSON.parse(await file.text());if(v.schema!=='nyra-historical-batch-v1')throw Error('Invalid batch backup');evaluateHistoricalBatch(v.cards,v.strategyId);recoveryPreview=true;cards=v.cards;issues=Array.isArray(v.importIssues)?v.importIssues:[];el('strategy').value=v.strategyId;render();status('Batch reopened and recalculated.');}catch(e){cards=[];issues=[];result=null;recoveryPreview=false;el('report').replaceChildren();status('Batch could not be reopened: '+e.message);}finally{el('open').value='';lock(false);}};
}
+n.toFixed(2);
     for(const [label,value] of Object.entries({'Eligible races':s.races,'Exacta hits':s.hits,'Hit rate':s.hitRate==null?'—':s.hitRate.toFixed(2)+'%','Stake':money(s.stake),'Return':money(s.returned),'Profit':money(s.profit),'ROI':s.roi==null?'—':s.roi.toFixed(2)+'%','Maximum drawdown':money(s.maximumDrawdown),'Longest losing streak':s.longestLosingStreak,'Excluded':s.excluded,'Pending':pending.length,'Risk order':s.riskOrder}))add('div',label+': '+value,output);
     add('p','Retrospective only. Not independent validation. Older records without frozen CA-2 evidence remain pending.',output);
     const reasons=new Map();for(const p of pending)reasons.set(p.reason,(reasons.get(p.reason)||0)+1);
     for(const [reason,count] of reasons)add('div',reason+' · '+count,output);
    }catch(e){output.textContent='Key 3 evaluation unavailable: '+e.message;}finally{button.disabled=false;}
   });
  }
  if(conflictSummary){
   const details=add('details','');
   add('summary','Database-wide conflicts: '+conflictSummary.uniqueRaces+' races · '+conflictSummary.notices+' notices',details);
   for(const item of conflictSummary.byType)add('div',item.type.replaceAll('_',' ')+' · '+item.races+' races',details);
   for(const item of conflictSummary.races){
    let label=item.race;try{label=JSON.parse(item.race).join(' · ');}catch{}
    add('div',label+' · '+item.details.map(d=>d.type.replaceAll('_',' ')+(d.model?' '+d.model+' '+d.version:'')+' ('+d.occurrences+')').join('; '),details);
   }
  }
  const days=new Map();
  for(const c of subset){
   const key=JSON.stringify([c.snapshot.track,c.snapshot.date]);
   if(!days.has(key))days.set(key,{track:c.snapshot.track,date:c.snapshot.date,races:new Set(),official:new Set()});
   const day=days.get(key);
   for(const r of c.snapshot.races){const n=Number(r.race.number);day.races.add(n);if(c.officials?.[r.race.number]?.verified===true)day.official.add(n);}
  }
  const unique=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.track.localeCompare(b.track));
  const races=unique.reduce((n,d)=>n+d.races.size,0),official=unique.reduce((n,d)=>n+d.official.size,0);
  add('p',unique.length+' race days · '+races+' unique races · '+official+' with verified official records · '+(races-official)+' pending · '+subset.length+' evidence records');
  add('p',unique.length?'Coverage: '+unique[0].date+' through '+unique.at(-1).date:'No stored cards for this selection.');
  const details=add('details','');add('summary','Stored race dates ('+unique.length+' race days)',details);
  for(const d of unique)add('div',d.date+' · '+d.track+' · '+d.races.size+' races · '+(d.races.size-d.official.size)+' pending',details);
  const norm=trackKey;
  const retainedByDay=new Map();
  for(const chart of coverageCharts)for(const id of chart.parsed.identities||[]){
   const key=norm(id.track)+'|'+id.date;
   if(!retainedByDay.has(key))retainedByDay.set(key,[]);
   retainedByDay.get(key).push({chart,id});
  }
  const checklist=[['Track','Date','Race','Action','Retained chart files']];
  const pendingDays=unique.filter(d=>d.races.size>d.official.size);
  const needs=add('details','');add('summary','Results needing attention ('+pendingDays.length+' race days)',needs);
  for(const d of pendingDays){
   const retained=retainedByDay.get(norm(d.track)+'|'+d.date)||[];
   const line=add('div',d.date+' · '+inventoryTrackLabel(d.track),needs);
   for(const n of [...d.races].filter(n=>!d.official.has(n)).sort((a,b)=>a-b)){
    const matches=retained.filter(x=>Number(x.id.race)===n);
    const reasons=[...new Set(matches.flatMap(x=>(x.chart.parsed.pending||[]).filter(p=>Number(p.race)===n).map(p=>p.reason)))];
    const readable=matches.some(x=>(x.chart.parsed.races||[]).some(p=>Number(p.race)===n));
    const action=(readable?'Retained official result; reconciliation needed':matches.length?'Retained chart; '+(reasons.join('; ')||'official result unavailable'):retained.length?'Retained chart does not cover this race':'No retained chart; locate Equibase PDF');
    add('div','Race '+n+' · '+action,line);
    checklist.push([inventoryTrackLabel(d.track),d.date,n,action,[...new Set(retained.map(x=>x.chart.file))].join('; ')]);
   }
  }
  const storedDays=new Set(coverageCards.map(c=>norm(c.snapshot.track)+'|'+c.snapshot.date));
  const missing=new Map();
  for(const chart of coverageCharts)for(const id of chart.parsed.identities||[]){
   const key=norm(id.track)+'|'+id.date;
   if((track&&norm(track)!==norm(id.track))||storedDays.has(key))continue;
   missing.set(key,id);
  }
  const awaiting=add('details','');add('summary','Awaiting PPs ('+missing.size+' race days)',awaiting);
  for(const id of [...missing.values()].sort((a,b)=>a.date.localeCompare(b.date)))add('div',id.date+' · '+inventoryTrackLabel(id.track)+' · Equibase retained',awaiting);
  for(const id of missing.values())checklist.push([inventoryTrackLabel(id.track),id.date,'','Locate matching PP PDF',[...new Set((retainedByDay.get(norm(id.track)+'|'+id.date)||[]).map(x=>x.chart.file))].join('; ')]);
  const download=add('button','Download missing-files checklist (CSV)');
  download.type='button';download.disabled=checklist.length===1;
  download.onclick=()=>{
   const cell=v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
   const csv=checklist.map(row=>row.map(cell).join(',')).join('\r\n');
   const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;link.download='NYRA_missing_files_'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  add('p','Missing dates are not counted as losses. Model eligibility is evaluated separately.');
 }
 function setCoverage(a){coverageCards=a;const select=el('coverage-track'),previous=select.value;select.replaceChildren(new Option('All tracks',''));for(const track of [...new Set([...a.map(c=>c.snapshot.track),...coverageCharts.map(c=>c.parsed.identities[0].track)])].sort())select.add(new Option(track,track));if([...select.options].some(o=>o.value===previous))select.value=previous;renderCoverage();}
 el('coverage-track').onchange=renderCoverage;
 let inventoryEpoch=0;
 async function refreshArchive(){const epoch=++inventoryEpoch;try{const a=await readArchive(),charts=await readPendingCharts(),summary=await readConflictSummary();if(epoch!==inventoryEpoch)return;coverageCharts=charts;conflictSummary=summary;setCoverage(a);archiveStatus(a.length+' evidence records stored locally. Export backups regularly.');}catch(e){if(epoch===inventoryEpoch)archiveStatus('Database unavailable: '+e.message);}}
 let visibleRefreshTimer=null;
 const refreshVisible=()=>{
  if(!panel.isConnected||document.hidden||busy)return;
  if(visibleRefreshTimer!==null)clearTimeout(visibleRefreshTimer);
  visibleRefreshTimer=setTimeout(()=>{visibleRefreshTimer=null;if(panel.isConnected&&!document.hidden&&!busy)void refreshArchive();},100);
 };
 window.addEventListener('historical-evidence-changed',refreshVisible);
 window.addEventListener('pageshow',refreshVisible);
 window.addEventListener('focus',refreshVisible);
 document.addEventListener('visibilitychange',refreshVisible);
 async function archiveAdd(incoming,{rejectNewConflicts=false}={}){++inventoryEpoch;await migrateLegacyEvidence();const r=await appendEvidence(incoming,{rejectNewConflicts});coverageCharts=await readPendingCharts();setCoverage(r.records);archiveStatus(r.records.length+' evidence records stored; '+r.conflicts.length+' conflicts retained without overwrite.');return {before:r.previousRecordCount,after:r.records.length};}
 el('append').onclick=async()=>{if(busy||!cards.length)return;lock(true);status('Saving batch to database…');try{await new Promise(resolve=>setTimeout(resolve,0));const saved=await archiveAdd(cards,{rejectNewConflicts:recoveryPreview});status('Batch saved successfully. Evidence records: '+saved.before+' → '+saved.after+' ('+(saved.after-saved.before)+' added). '+(saved.after===saved.before?'No new evidence records. ':'')+el('archive-status').textContent);}catch(e){archiveStatus(e.message);status('Database save could not be confirmed: '+e.message);}finally{lock(false);}};
 el('archive-import').onchange=async()=>{if(busy)return;lock(true);try{const incoming=[];for(const f of el('archive-import').files){const v=JSON.parse(await f.text());if(['nyra-historical-batch-v1','nyra-historical-archive-v1'].includes(v.schema)&&Array.isArray(v.cards))incoming.push(...v.cards);else if(v.schema==='nyra-historical-archive-evidence-v1'&&Array.isArray(v.records)){await importEvidenceData(v);}else if(v.snapshot&&v.officials)incoming.push({snapshot:v.snapshot,officials:v.officials,...(v.pendingInputs?{pendingInputs:v.pendingInputs}:{})});else throw Error('Unsupported historical backup: '+f.name);}await archiveAdd(incoming);}catch(e){archiveStatus(e.message);}finally{el('archive-import').value='';lock(false);}};
 el('archive-export').onclick=async()=>{if(busy)return;lock(true);try{await migrateLegacyEvidence();const a=await downloadEvidenceData(),url=URL.createObjectURL(new Blob([JSON.stringify(a,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='Historical_Archive_'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){archiveStatus(e.message);}finally{lock(false);}};
 el('archive-open').onclick=async()=>{if(busy)return;lock(true);try{await migrateLegacyEvidence();location.href='./historical-roi-simulator.html';}catch(e){archiveStatus(e.message);lock(false);}};
 refreshArchive();
 function render(){
  result=cards.length?{...evaluateHistoricalBatch(cards,el('strategy').value),importIssues:issues}:null;
  const report=el('report');report.replaceChildren();
  const add=(tag,value,parent=report)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;};
  if(result){
   add('p',result.cards.length+' cards evaluated. '+result.notice);
   const wrap=add('div','');wrap.style.overflowX='auto';const table=add('table','',wrap),head=add('tr','',table);
   for(const h of ['Model','Races','Winners','Exact #2','Exactas','Stake','Return','ROI','Drawdown','No-return streak','Median exacta'])add('th',h,head);
   for(const s of result.summary){const row=add('tr','',table);for(const v of [s.label,s.races,s.winners,s.exactSecond,s.exactaHits,s.stake.toFixed(2),s.returned.toFixed(2),s.roi===null?'—':s.roi.toFixed(2)+'%',s.bankroll.maxDrawdown.toFixed(2),s.bankroll.longestNoReturn,s.bankroll.medianExacta??'—'])add('td',String(v),row);}
   for(const g of result.commonComparisons||[]){
    add('h3','RR vs RR Adaptive — common races');
    add('p',g.races+' common eligible races; equal stakes per model.');
    const w=add('div','');w.style.overflowX='auto';const t=add('table','',w),h=add('tr','',t);
    for(const label of ['Model','Races','Wins','Ordered top two','Stake','Return','ROI'])add('th',label,h);
    for(const m of g.summary){const row=add('tr','',t);for(const v of [m.label,m.races,m.winners,m.orderedTopTwo,m.stake.toFixed(2),m.returned.toFixed(2),m.roi==null?'—':m.roi.toFixed(2)+'%'])add('td',String(v),row);}
   }
   add('h3','Exacta payout consistency ($1 basis)');
   const riskWrap=add('div','');riskWrap.style.overflowX='auto';const risk=add('table','',riskWrap),rh=add('tr','',risk);
   for(const h of ['Model','Mean payout','Under $5','$5–9.99','$10–19.99','$20–49.99','$50–99.99','$100+','Longest exacta miss','Longest $20+ drought','Top 3 payout share','Net losing streak'])add('th',h,rh);
   for(const m of result.summary){const b=m.bankroll,row=add('tr','',risk),fmt=n=>n==null?'—':n.toFixed(2);for(const v of [m.label,fmt(b.meanExacta),...b.buckets.map(x=>x.count),b.longestExactaMiss,b.longestGap20,b.topThreeExactaShare==null?'—':fmt(b.topThreeExactaShare)+'%',b.longestNetLoss])add('td',String(v),row);}
   for(const [dimension,groups] of Object.entries(result.breakdowns||{})){
    add('h3','Results by '+dimension);
    const w=add('div','');w.style.overflowX='auto';const t=add('table','',w),h=add('tr','',t);
    for(const label of ['Group','Model','Races','Wins','Exact #2','Exactas','Win ROI','Box ROI','Combined ROI'])add('th',label,h);
    for(const g of groups)for(const m of g.summary){
     const row=add('tr','',t),a=m.byWager.exacta12||{stake:0,returned:0},b=m.byWager.exacta21||{stake:0,returned:0},stake=a.stake+b.stake;
     const fmt=n=>n===null?'—':n.toFixed(2)+'%';
     for(const v of [g.value,m.label,m.races,m.winners,m.exactSecond,m.exactaHits,fmt(m.byWager.win?.roi??null),fmt(stake?100*((a.returned+b.returned)/stake-1):null),fmt(m.roi)])add('td',String(v),row);
    }
   }
  }
  const diagnostics=[...issues,...(result?.pending||[])];
  const waiting=issue=>/^(Official result not yet entered|Chart retained; awaiting matching PP)/i.test(String(issue.reason||''));
  const describe=issue=>{const location=[issue.track,issue.date,issue.race!=null?'Race '+issue.race:null,issue.file,(!issue.track&&!issue.date?issue.identity:null)].filter(Boolean).join(' · ');return (location?location+': ':'')+(issue.reason||'Review required');};
  for(const [label,entries] of [['Import and reconciliation issues',diagnostics.filter(i=>!waiting(i))],['Awaiting PPs or official results',diagnostics.filter(waiting)]]){
   if(!entries.length)continue;
   const section=add('details','');add('summary',label+' ('+entries.length+')',section);
   for(const issue of entries)add('p',describe(issue),section);
   const copy=add('button','Copy '+label.toLowerCase(),section);copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(entries.map(describe).join('\n'));copy.textContent='Copied';}catch{copy.textContent='Copy unavailable; select diagnostic text instead';}};
  }
  el('save').disabled=!result;el('append').disabled=busy||!cards.length;
 }
 function lock(value){busy=value;for(const k of ['pp','chart','strategy','run','recover','open','append','archive-import','archive-export','archive-open'])el(k).disabled=value;el('save').disabled=value||!result;el('append').disabled=value||!cards.length;}
 let recoveryPreview=false;
 async function runBatch(recover=false){
  if(busy)return;const ppFiles=recover?[]:[...el('pp').files],chartFiles=recover?[]:[...el('chart').files];
  if(!recover&&!ppFiles.length&&!chartFiles.length){status('Select PP files, Equibase charts, or both.');return;}
  lock(true);recoveryPreview=recover;cards=[];issues=[];result=null;el('report').replaceChildren();
  try{
   const pps=[],charts=[];
   for(const file of ppFiles){try{status('Reading PP '+file.name);const card=parsePPCard(await pdfPages(file,s=>status(file.name+': '+s)),{sourceName:file.name});card.source_sha256=await hash(file);pps.push({file:file.name,card});}catch(e){issues.push({file:file.name,reason:e.message});}}
   for(const file of chartFiles){try{status('Reading chart '+file.name);const pages=await pdfPages(file,s=>status(file.name+': '+s));let parsed;try{parsed=parseEquibaseResults(pages,{sourceRef:file.name});}catch(error){if(/No readable Equibase race headings/i.test(error.message)){let isPP=false;try{const candidate=parsePPCard(pages,{sourceName:file.name});isPP=Object.keys(candidate?.races||{}).length>0;}catch{}if(isPP)throw Error('This file is a past performance PDF. Select it under PP files, not Equibase charts.');}throw error;}charts.push({file:file.name,parsed,sha256:await hash(file)});}catch(e){issues.push({file:file.name,reason:e.message});}}
   const retained=await readPendingCharts();
   if(recover)charts.push(...retained);
   const normCard=trackKey;
   for(const p of pps){const matching=retained.filter(c=>c.parsed.identities.some(i=>normCard(i.track)===normCard(p.card.track)&&i.date===p.card.date));for(const c of matching){if(!charts.some(x=>x.sha256===c.sha256))charts.push(c);}}
   if(charts.length){
    const stored=await readArchive();
    const norm=trackKey;
    const seenCharts=new Set();
    let recoveryBaseline=null;
    for(const chart of charts){
     const ids=chart.parsed.identities||[],id=ids[0];
     if(!id||ids.some(x=>norm(x.track)!==norm(id.track)||x.date!==id.date)){issues.push({file:chart.file,reason:'Chart must contain one track/date'});continue;}
     if(pps.some(p=>norm(p.card.track)===norm(id.track)&&p.card.date===id.date))continue;
     const identity=JSON.stringify([norm(id.track),id.date]);
     if(seenCharts.has(identity))continue;
     seenCharts.add(identity);
     const group=charts.filter(x=>x.parsed.identities?.some(y=>norm(y.track)===norm(id.track)&&y.date===id.date));
     const candidates=stored.filter(c=>norm(c.snapshot.track)===norm(id.track)&&c.snapshot.date===id.date&&c.pendingInputs?.length);
     const unique=new Map(candidates.map(c=>[JSON.stringify(c.pendingInputs.map(p=>[p.card.source_sha256,p.card.parser_version]).sort()),c.pendingInputs]));
     const verifiedRaces=new Set(stored.filter(c=>norm(c.snapshot.track)===norm(id.track)&&c.snapshot.date===id.date).flatMap(c=>Object.entries(c.officials||{}).filter(([,o])=>o.verified===true).map(([n])=>Number(n))));
     if(recover&&group.every(c=>c.parsed.identities.every(i=>verifiedRaces.has(Number(i.race))))&&!unique.size){issues.push({file:chart.file,identity,reason:'Stored results already verified; retained chart not revalidated without matching PP source. Manual review if results differ.'});continue;}
     if(unique.size!==1){if(!unique.size){if(!recover){await appendPendingCharts(group);await refreshArchive();}issues.push({file:chart.file,identity,reason:'Chart retained; awaiting matching PP'});}else issues.push({file:chart.file,identity,reason:'Multiple pending PP source sets ('+unique.size+'); manual review required'});continue;}
     const paired=pairHistoricalCards([...unique.values()][0],group,{allowPending:true});
     issues.push(...paired.issues);
     for(const pair of paired.pairs){try{const c=reconcileBatchPair(pair,el('strategy').value);issues.push(...c.issues);if(c.snapshot){
      if(recover){
       const sourceKey=x=>JSON.stringify((x.snapshot.sources||[]).map(s=>[s.provider,s.sha256,s.parserVersion]).sort());
       const prior=stored.filter(x=>norm(x.snapshot.track)===norm(c.snapshot.track)&&x.snapshot.date===c.snapshot.date&&sourceKey(x)===sourceKey(c));
       const already=new Set(prior.flatMap(x=>Object.entries(x.officials||{}).filter(([,o])=>o.verified===true).map(([n])=>n)));
       const newlyVerified=Object.entries(c.officials||{}).some(([n,o])=>o.verified===true&&!already.has(n));
       const before=recoveryBaseline??(recoveryBaseline=mergeEvidence(stored,[])),after=mergeEvidence(stored,[c]);
       const existingConflicts=new Set(before.conflicts.map(x=>JSON.stringify(x)));
       const newConflicts=after.conflicts.filter(x=>!existingConflicts.has(JSON.stringify(x)));
       if(newConflicts.length)issues.push({identity:pair.identity,reason:'Recovery conflicts with stored evidence; manual review required',conflicts:newConflicts});
       if(!newlyVerified&&!newConflicts.length){if(!Object.keys(c.officials||{}).length)issues.push({identity:pair.identity,reason:'Recovery produced no verified official races'});continue;}
       if(after.records.length===before.records.length){issues.push({identity:pair.identity,reason:'Recovery produced no new archive record'});continue;}
      }
      cards.push(c);
     }}catch(e){issues.push({identity:pair.identity,reason:e.message});}}
    }
    if(!ppFiles.length){render();status(cards.length+' cards reconciled from retained PPs; '+issues.length+' issues. '+(cards.length?'Review before selecting 3. Save batch to database.':'No batch to save; review diagnostics below.'));return;}
    for(let i=charts.length-1;i>=0;i--){const ids=charts[i].parsed.identities||[];if(ids.length&&!pps.some(p=>ids.some(id=>norm(p.card.track)===norm(id.track)&&p.card.date===id.date)))charts.splice(i,1);}
   }
   const paired=pairHistoricalCards(pps,charts,{allowPending:true});issues.push(...paired.issues);
   for(const [i,pair] of paired.pairs.entries()){status('Scoring card '+(i+1)+' of '+paired.pairs.length);try{const c=reconcileBatchPair(pair,el('strategy').value);issues.push(...c.issues);if(c.snapshot)cards.push(c);}catch(e){issues.push({identity:pair.identity,reason:e.message});}await new Promise(resolve=>setTimeout(resolve,0));}
   render();status(cards.length+' cards evaluated; '+issues.length+' import or reconciliation issues.');
  }catch(e){status(e.message);}finally{lock(false);}
 }
 el('run').onclick=()=>runBatch(false);
 el('recover').onclick=()=>runBatch(true);
 el('strategy').onchange=()=>{if(!busy)render();};
 el('save').onclick=()=>{if(!result||busy)return;const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Historical_Batch_'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 el('open').onchange=async()=>{const file=el('open').files[0];if(!file||busy)return;lock(true);try{const v=JSON.parse(await file.text());if(v.schema!=='nyra-historical-batch-v1')throw Error('Invalid batch backup');evaluateHistoricalBatch(v.cards,v.strategyId);recoveryPreview=true;cards=v.cards;issues=Array.isArray(v.importIssues)?v.importIssues:[];el('strategy').value=v.strategyId;render();status('Batch reopened and recalculated.');}catch(e){cards=[];issues=[];result=null;recoveryPreview=false;el('report').replaceChildren();status('Batch could not be reopened: '+e.message);}finally{el('open').value='';lock(false);}};
}
