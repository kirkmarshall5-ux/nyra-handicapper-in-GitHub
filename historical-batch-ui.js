import {trackKey} from './historical-track-identity.js';
import {historicalCoverageView} from './historical-coverage-view.js';
import {parsePPCard} from './pp-format-router.js?v=20261222-no-contest';
import {parseEquibaseResults} from './equibase-results-parser.js';
import {pairHistoricalCards} from './historical-batch-pairing.js';
import {reconcileBatchPair} from './historical-batch-reconcile.js?v=20261222-validation-v2';
import {evaluateHistoricalBatch} from './historical-batch.js?v=20261207-adaptive';
import {evaluateCurrentReport,evaluateSavedValidation,CURRENT_REPORT_WAGERS} from './historical-current-report.js?v=20261222-validation-v2';
import {readEvidence,readConfirmedNonRunKeys,readConflictSummary,migrateLegacyEvidence,appendEvidence,downloadEvidenceData,readPendingCharts,appendPendingCharts,importEvidenceData,compactEvidenceBackup} from './historical-evidence-storage.js';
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
 panel.innerHTML='<h2>Add Historical Files</h2><p><a class="tab" href="./historical-database-management.html">Historical Database Management</a> <a class="tab" href="https://nyra-roi-research.kirkmarshall5.chatgpt.site/#audit">Historical Research &amp; ROI Simulator</a></p><p>Step 1: Select PP PDFs, Equibase result PDFs, or both. Step 2: Process selected files. Step 3: Review the batch and save it to the database. Unmatched charts are retained; PP-only races await official results.</p><label>PP files (Brisnet or DRF) <input data-pp type="file" multiple accept=".pdf,application/pdf"></label><label>Equibase charts (result PDFs) <input data-chart type="file" multiple accept=".pdf,application/pdf"></label><p>Current report: $2 win and $2-base straight exactas. Combined (Validation Needed) has its own results; older Combined (Research) results are separate. Reprocess original Brisnet PDFs with matching charts to capture the new version.</p><button data-run type="button">2. Process selected files</button><button data-recover type="button">Preview retained chart recovery</button><button data-append type="button">3. Save batch to database</button><button data-save type="button" disabled>Download batch JSON</button><label>Reopen batch <input data-open type="file" accept=".json,application/json"></label><p data-status role="status" aria-live="polite"></p><div data-report></div><hr><h3>Historical database</h3><button data-validation-history type="button">Evaluate saved Combined validation results</button><div data-validation-report></div><p data-archive-status role="status"></p><label>Database coverage <select data-coverage-track></select></label><div data-coverage></div><label>Import saved history <input data-archive-import type="file" multiple accept=".json,application/json"></label><button data-archive-export type="button">Export database backup</button><button data-archive-open type="button">Open Historical Research &amp; ROI Simulator</button><p>Export the database backup, then import it in the ROI Simulator. The two sites keep separate browser-local copies.</p>';
 root.prepend(panel);const el=k=>panel.querySelector('[data-'+k+']'),status=s=>el('status').textContent=s;
 const styles=document.createElement('style');styles.textContent='.historical-batch-actions button{min-height:44px;margin:4px 6px 4px 0;padding:10px 14px;font-weight:600;border-radius:6px}.historical-batch-actions button[data-run]:not(:disabled){background:#285b9b;color:#fff;border:1px solid #285b9b}.historical-batch-actions button[data-append]:not(:disabled){background:#23764b;color:#fff;border:1px solid #23764b}.historical-batch-actions button:disabled{opacity:.55;cursor:default}.historical-batch-actions [data-status]{font-weight:600;min-height:1.5em;overflow-wrap:anywhere}.historical-batch-actions details summary{cursor:pointer;padding:8px 0}';panel.classList.add('historical-batch-actions');panel.prepend(styles);
 el('append').disabled=true;
 const backupStrategy='WIN_EXACTA'; // Legacy export/reconciliation contract, not the displayed report.
 let cards=[],issues=[],result=null,busy=false;
 const archiveStatus=s=>el('archive-status').textContent=s;
 let coverageCards=[],coverageCharts=[],conflictSummary=null,nonRunKeys=new Set();
 function renderCoverage(){
  const select=el('coverage-track'),track=select.value,out=el('coverage');out.replaceChildren();
  const view=historicalCoverageView(coverageCards,coverageCharts,{selectedTrack:track,nonRunKeys});
  const add=(tag,value,parent=out)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;};
  if(conflictSummary){
   const details=add('details','');
   add('summary','Database-wide conflicts: '+conflictSummary.uniqueRaces+' races · '+conflictSummary.notices+' notices',details);
   for(const item of conflictSummary.byType)add('div',item.type.replaceAll('_',' ')+' · '+item.races+' races',details);
   for(const item of conflictSummary.races){
    let label=item.race;try{label=JSON.parse(item.race).join(' · ');}catch{}
    add('div',label+' · '+item.details.map(d=>d.type.replaceAll('_',' ')+(d.model?' '+d.model+' '+d.version:'')+' ('+d.occurrences+')').join('; '),details);
   }
  }
  const unique=view.storedDays;
  add('p',unique.length+' race days · '+view.uniqueRaces+' unique races · '+view.verifiedRaces+' with verified official records · '+view.reviewedHoldCount+' reviewed settlement holds · '+view.unreviewedRaces+' awaiting review · '+view.evidenceRecords+' evidence records');
  add('p',unique.length?'Coverage: '+unique[0].date+' through '+unique.at(-1).date:'No stored cards for this selection.');
  const details=add('details','');add('summary','Stored race dates ('+unique.length+' race days)',details);
  for(const d of unique)add('div',d.date+' · '+d.track+' · '+d.races.size+' races · '+d.reviewedHolds+' reviewed holds · '+d.unreviewed.length+' awaiting review',details);
  const checklist=[['Track','Date','Race','Action','Retained chart files','Recorded chart filenames','Recorded PP files']];
  const section=(title,days,chartOnly=false,includeChecklist=true)=>{
   const parent=add('details','');add('summary',title+' ('+days.length+' race days)',parent);
   for(const d of days){
    const line=add('div',d.date+' · '+d.track+(chartOnly?' · Equibase retained':''),parent);
    for(const e of d.entries){
     add('div','Race '+e.number+' · '+e.action,line);
     if(includeChecklist)checklist.push([d.track,d.date,e.number,e.action,e.files.join('; '),(e.recordedChartFiles??[]).join('; '),[...(d.ppFiles??[])].join('; ')]);
    }
   }
  };
  section('Results needing attention',view.resultsNeedingAttention);
  section('Reviewed settlement holds — not wagered',view.reviewedExceptionHolds,false,false);
  section('Awaiting PPs',view.awaitingPP,true);
  section('Partial cards needing review',view.partialCards);
  add('p',view.nonRunCount+' confirmed cancelled / no-contest races; excluded from missing-files checklist and ROI.');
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
 function setCoverage(a){coverageCards=a;const select=el('coverage-track'),previous=trackKey(select.value);select.replaceChildren(new Option('All tracks',''));const view=historicalCoverageView(a,coverageCharts,{nonRunKeys});for(const option of view.trackOptions)select.add(new Option(option.label,option.value));if([...select.options].some(o=>o.value===previous))select.value=previous;renderCoverage();}
 el('coverage-track').onchange=renderCoverage;
 let inventoryEpoch=0;
 async function refreshArchive(){const epoch=++inventoryEpoch;try{const a=await readArchive(),charts=await readPendingCharts(),summary=await readConflictSummary(),nonRun=await readConfirmedNonRunKeys();if(epoch!==inventoryEpoch)return;coverageCharts=charts;conflictSummary=summary;nonRunKeys=nonRun;setCoverage(a);archiveStatus(a.length+' evidence records stored locally. Export backups regularly.');}catch(e){if(epoch===inventoryEpoch)archiveStatus('Database unavailable: '+e.message);}}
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
 async function archiveAdd(incoming,{rejectNewConflicts=false}={}){++inventoryEpoch;await migrateLegacyEvidence();const r=await appendEvidence(incoming,{rejectNewConflicts});coverageCharts=await readPendingCharts();nonRunKeys=await readConfirmedNonRunKeys();setCoverage(await readEvidence());archiveStatus(r.records.length+' evidence records stored; '+r.conflicts.length+' conflicts retained without overwrite.');return {before:r.previousRecordCount,after:r.records.length};}
 el('append').onclick=async()=>{if(busy||!cards.length)return;lock(true);status('Saving batch to database…');try{await new Promise(resolve=>setTimeout(resolve,0));const saved=await archiveAdd(cards,{rejectNewConflicts:recoveryPreview});status('Batch saved successfully. Evidence records: '+saved.before+' → '+saved.after+' ('+(saved.after-saved.before)+' added). '+(saved.after===saved.before?'No new evidence records. ':'')+el('archive-status').textContent);}catch(e){archiveStatus(e.message);status('Database save could not be confirmed: '+e.message);}finally{lock(false);}};
 el('archive-import').onchange=async()=>{if(busy)return;lock(true);try{const incoming=[];for(const f of el('archive-import').files){const v=JSON.parse(await f.text());if(['nyra-historical-batch-v1','nyra-historical-archive-v1'].includes(v.schema)&&Array.isArray(v.cards))incoming.push(...v.cards);else if(['nyra-historical-archive-evidence-v1','nyra-historical-archive-compact-v1'].includes(v.schema)&&Array.isArray(v.records)){await importEvidenceData(v);}else if(v.snapshot&&v.officials)incoming.push({snapshot:v.snapshot,officials:v.officials,...(v.pendingInputs?{pendingInputs:v.pendingInputs}:{})});else throw Error('Unsupported historical backup: '+f.name);}await archiveAdd(incoming);}catch(e){archiveStatus(e.message);}finally{el('archive-import').value='';lock(false);}};
 el('archive-export').onclick=async()=>{if(busy)return;lock(true);try{await migrateLegacyEvidence();const a=compactEvidenceBackup(await downloadEvidenceData()),url=URL.createObjectURL(new Blob([JSON.stringify(a)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='NYRA_Compact_Database_'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){archiveStatus(e.message);}finally{lock(false);}};
 el('archive-open').onclick=async()=>{if(busy)return;lock(true);try{await migrateLegacyEvidence();location.href='https://nyra-roi-research.kirkmarshall5.chatgpt.site/#audit';}catch(e){archiveStatus(e.message);lock(false);}};
 el('validation-history').onclick=async()=>{
  if(busy)return;const out=el('validation-report');out.textContent='Evaluating saved validation results…';el('validation-history').disabled=true;
  try{
   const result=evaluateSavedValidation(await readArchive()),fmt=v=>v==null?'—':v.toFixed(2)+'%';
   out.replaceChildren();const add=(tag,t,parent=out)=>{const e=document.createElement(tag);e.textContent=t;parent.append(e);return e;};
   add('p','Saved database · new model version only · retrospective. Quarantined conflicting races (all models): '+result.quarantinedRaces+'. Missing results are not losses.');
   const t=add('table',''),head=add('tr','',t);for(const h of ['Surface / distance','Races','Win %','Win ROI','1→2 ROI','1→2,3 ROI','1→2,3,4 ROI','Both top four'])add('th',h,head);
   for(const {value,summary:m} of [{value:'All',summary:result.summary},...result.breakdowns]){const r=add('tr','',t);for(const v of [value,m.wagers.win.races,fmt(m.winPct),...['win','exacta12','exacta123','exacta1234'].map(k=>fmt(m.wagers[k].roi)),m.bothTopFour])add('td',String(v),r);}
   if(!result.summary.wagers.win.races)add('p','No settled races for the new model yet. Process Brisnet and matching charts, then save the batch.');
  }catch(e){out.textContent='Validation history unavailable: '+e.message;}finally{el('validation-history').disabled=false;}
 };
 refreshArchive();
 function render(){
  result=cards.length?{...evaluateHistoricalBatch(cards,backupStrategy),importIssues:issues}:null;
  if(result)result.currentReport=evaluateCurrentReport(result.cards);
  const report=el('report');report.replaceChildren();
  const add=(tag,value,parent=report)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;};
  if(result){
   add('p',result.cards.length+' cards evaluated. '+result.notice);
   const current=result.currentReport,fmt=n=>n==null?'—':n.toFixed(2),roi=(w,reference=w.races)=>w.roi==null?'—':fmt(w.roi)+'%'+(w.races!==reference?' ('+w.races+' races)':'');
   const table=(headers,parent=report)=>{const wrap=add('div','',parent);wrap.style.overflowX='auto';const t=add('table','',wrap),h=add('tr','',t);for(const label of headers)add('th',label,h);return t;};
   const row=(t,values)=>{const r=add('tr','',t);for(const v of values)add('td',String(v),r);};
   const labelFor=key=>CURRENT_REPORT_WAGERS.find(([id])=>id===key)[1]+' ROI';
   const standard=['exacta12','exacta123','exacta1234'];
   const values=m=>[m.label,m.wagers.win.races,m.wagers.win.hits,m.winPct==null?'—':fmt(m.winPct)+'%',roi(m.wagers.win),...standard.flatMap(key=>[m.wagers[key].hits,roi(m.wagers[key],m.wagers.win.races)]),...['combined12','combined123'].map(key=>roi(m.wagers[key],m.wagers.win.races))];
   add('h3','Current model and wager results');
   add('p','Straight exactas use model ranks. The $4 and $6 combined strategies are alternatives. ROI uses the displayed race count unless a different eligible count is shown. Excludes PASS, FTS and unverified or unavailable data.');
   const headers=['Model','Races','Winners','Win %',labelFor('win'),'1→2 hits',labelFor('exacta12'),'1→2,3 hits',labelFor('exacta123'),'1→2,3,4 hits',labelFor('exacta1234'),labelFor('combined12'),labelFor('combined123')];
   const main=table([...headers,'Median exacta ($2)']);
   for(const m of current.summary)row(main,[...values(m),fmt(m.exactaStats.medianExacta)]);
   const matched=add('details','');add('summary','Matched-race comparison: Combined (Research) and Brisnet models',matched);
   add('p','Only races on which all six models and references have valid results for all four standard wagers. No PASS overrides.',matched);
   const matchedTable=table(headers,matched);for(const m of current.commonSummary)row(matchedTable,values(m));
   const newMatched=add('details','');add('summary','Matched-race comparison: Combined (Validation Needed) and Brisnet models',newMatched);
   add('p','New fixed model only. Same eligible races and four standard wagers.',newMatched);
   const newTable=table(headers,newMatched);for(const m of current.validationCommonSummary)row(newTable,values(m));
   const newTrace=add('details','');add('summary','Combined validation evidence and PASS reasons ('+current.validationEvidence.length+' races)',newTrace);
   const vt=table(['Track','Date','Race','Surface/distance','Models influencing ranks','Top four / PASS reason'],newTrace);
   for(const x of current.validationEvidence)row(vt,[x.track,x.date,x.race,x.segment??'—',x.roles.join('; '),x.decision==='RATEABLE'?x.order.slice(0,4).join('–')+(x.settlementIncluded?'':' · not settled: '+(x.settlementReason??'pending')):x.reason]);
   const newRisk=add('details','');add('summary','Combined validation coverage and standard wager risk',newRisk);
   const rt=table(['Wager','Races','ROI','Drawdown','Longest no-return streak'],newRisk);
   const vm=current.summary.find(m=>m.id==='ca2CombinedValidation');
   if(vm){add('p','Winner in top four: '+vm.winnerTopFour+' / '+vm.wagers.win.races+' · Both exacta finishers in top four: '+vm.bothTopFour+' / '+vm.wagers.win.races,newRisk);for(const key of ['win',...standard])row(rt,[labelFor(key),vm.wagers[key].races,roi(vm.wagers[key]),fmt(vm.standardRisk[key].maxDrawdown),vm.standardRisk[key].longestNoReturn]);}
   const trace=add('details','');add('summary','Combined model evidence and PASS reasons ('+current.combinedEvidence.length+' races)',trace);
   const traces=table(['Track','Date','Race','Surface/distance','Models influencing ranks','Top four / PASS reason'],trace);
   for(const x of current.combinedEvidence)row(traces,[x.track,x.date,x.race,x.segment??'—',x.roles.join('; '),x.decision==='RATEABLE'?x.order.slice(0,4).join('–')+(x.settlementIncluded?'':' · not settled: '+(x.settlementReason??'pending')):x.reason]);
   const riskDetails=add('details','');add('summary','Combined strategy stake and risk details',riskDetails);
   for(const [key,title,riskKey] of [['combined12','Win + exacta 1→2 ($4)','bankroll12'],['combined123','Win + exacta 1→2,3 ($6)','bankroll123']]){
    add('h3',title,riskDetails);
    const t=table(['Model','Races','Stake','Return','ROI','Drawdown','No-return streak','Net losing streak'],riskDetails);
    for(const m of current.summary){const w=m.wagers[key],b=m[riskKey];row(t,[m.label,w.races,fmt(w.stake),fmt(w.returned),roi(w),fmt(b.maxDrawdown),b.longestNoReturn,b.longestNetLoss]);}
   }
   add('h3','Exacta payout consistency ($2 basis)');
   add('p','Straight 1→2 and 1→3 tickets; winning $2 payouts counted once. Streaks use eligible $4 exacta-only races.');
   const risk=table(['Model','Mean payout','Median payout','Under $5','$5–9.99','$10–19.99','$20–49.99','$50–99.99','$100+','Longest exacta miss','Longest $20+ drought','Top 3 payout share','Net losing streak']);
   for(const m of current.summary){const b=m.exactaStats;row(risk,[m.label,fmt(b.meanExacta),fmt(b.medianExacta),...b.buckets.map(x=>x.count),b.longestExactaMiss,b.longestGap20,b.topThreeExactaShare==null?'—':fmt(b.topThreeExactaShare)+'%',b.longestNetLoss]);}
   for(const [dimension,groups] of Object.entries(current.breakdowns)){
    add('h3','Results by '+(dimension==='surfaceDistance'?'surface and distance category':dimension));
    const t=table(['Group',...headers]);
    for(const g of groups)for(const m of g.summary)row(t,[g.value,...values(m)]);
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
 function lock(value){busy=value;for(const k of ['pp','chart','run','recover','open','append','archive-import','archive-export','archive-open'])el(k).disabled=value;el('save').disabled=value||!result;el('append').disabled=value||!cards.length;}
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
     for(const pair of paired.pairs){try{const c=reconcileBatchPair(pair,backupStrategy);issues.push(...c.issues);if(c.snapshot){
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
   for(const [i,pair] of paired.pairs.entries()){status('Scoring card '+(i+1)+' of '+paired.pairs.length);try{const c=reconcileBatchPair(pair,backupStrategy);issues.push(...c.issues);if(c.snapshot)cards.push(c);}catch(e){issues.push({identity:pair.identity,reason:e.message});}await new Promise(resolve=>setTimeout(resolve,0));}
   render();status(cards.length+' cards evaluated; '+issues.length+' import or reconciliation issues.');
  }catch(e){status(e.message);}finally{lock(false);}
 }
 el('run').onclick=()=>runBatch(false);
 el('recover').onclick=()=>runBatch(true);
 el('save').onclick=()=>{if(!result||busy)return;const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Historical_Batch_'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 el('open').onchange=async()=>{const file=el('open').files[0];if(!file||busy)return;lock(true);try{const v=JSON.parse(await file.text());if(v.schema!=='nyra-historical-batch-v1')throw Error('Invalid batch backup');evaluateHistoricalBatch(v.cards,v.strategyId);recoveryPreview=true;cards=v.cards;issues=Array.isArray(v.importIssues)?v.importIssues:[];render();status('Batch reopened and recalculated.');}catch(e){cards=[];issues=[];result=null;recoveryPreview=false;el('report').replaceChildren();status('Batch could not be reopened: '+e.message);}finally{el('open').value='';lock(false);}};
}



