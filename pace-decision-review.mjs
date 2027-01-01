// Read-only view of the current Race Day inputs. No persistence, wagering or ranking writes.
import {activeRunner} from './active-field.js';
import {rankBrisnetResearch} from './brisnet-research.js';
import {rankBrisnetModels} from './brisnet-models.js';
import {rankCA2Locked} from './ca2-raceday.js';
import {ca2PassDiagnostics} from './ca2-pass-diagnostics.js';
import {profile,parse} from './ca2-profile.mjs';
import {recalculate} from './ca2.mjs';
import {researchProfile} from './combined-validation.mjs';
import {predict,VERSION} from './frozen-combined-review.mjs';
import {MODEL} from './contender-model.js';
const n=h=>String(h.n??'').trim().toUpperCase();
const order=m=>m?.order?.map(String)??m?.rankings?.map(n)??[];
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const full=(a,f)=>a.length===f.length&&new Set(a).size===f.length&&a.every(x=>f.includes(x));
const fmt=(x,d=3)=>Number.isFinite(x)?x.toFixed(d):'—';
const pretty=s=>String(s).replaceAll('_',' ').replace('beyer','speed').replace('Beyer','Speed');
const makeModel=(id,label,m)=>({id,label,decision:m?.decision??'UNAVAILABLE',reason:m?.reason??null,order:order(m)});
function contextualTrace(r,rr,method){
 const profiles=Object.create(null);
 for(const h of r.horses.filter(activeRunner)){
  const lines=h.ratings?.lines??[],pars=l=>l.source?.ca2_calls?.status==='OPERATOR_CALLS_VERIFIED'?parse(l):null;
  const base=profile(lines,r.date,pars);if(!base)return null;
  const history=lines.filter(l=>typeof l.date==='string'&&l.date<r.date).sort((a,b)=>b.date.localeCompare(a.date)).flatMap(l=>{const q=pars(l);return q?[{days:(Date.parse(r.date)-Date.parse(l.date))/86400000,surface:l.surface,distance:l.furlongs,positions:q[0],field:q[1],pace:[l.late,l.speed,l.e1,l.e2]}]:[];});
  const p=researchProfile(history,base,{surface:r.surface,distance:r.distance_furlongs,method});if(!p)return null;profiles[n(h)]=p;
 }
 const z=recalculate(rr,profiles);return trace(z,rr,method);
}
function trace(z,rr,method){
 if(z?.decision!=='RATEABLE'||!z.scores||!full(z.fp1??[],rr)||!full(z.rs3??[],rr)||!full(z.order??[],rr)||!rr.every(p=>Number.isFinite(z.scores[p]?.[1])))return null;
 return {method,fp1:z.fp1,rs3:z.rs3,gate:[...rr].sort((a,b)=>z.scores[b][1]-z.scores[a][1]).slice(0,2),gateScores:Object.fromEntries(rr.map(p=>[p,z.scores[p][1]])),baselineOrder:z.order};
}
export function buildPaceDecisionReview(d,brisRace,preview,combined){
 const unavailable=reason=>({available:false,reason,race:d?.race});
 if(d?.demonstration)return unavailable('Load a current Brisnet PP to compare the models.');
 const rrModel=d?.models?.find(m=>m.id==='brisResearch'),bcModel=d?.models?.find(m=>m.id==='brisContender');
 if(!brisRace||!rrModel?.available||!bcModel?.available)return unavailable(rrModel?.reason||bcModel?.reason||'Matching Brisnet PP required.');
 const horses=brisRace.horses.filter(activeRunner),field=horses.map(n);
 if(!field.length||!full(d.field.map(n),field)||field.some(p=>!p))return unavailable('The active field differs from Race Day; comparison withheld.');
 const rr=rankBrisnetResearch(brisRace),bc=rankBrisnetModels(brisRace)?.contender;
 if(!rr||!bc||!same(order(rr),order(rrModel))||!same(order(bc),order(bcModel))||rr.decision!==rrModel.decision||bc.decision!==bcModel.decision)return unavailable('Race Day ranking parity failed; comparison withheld.');
 const pp=[...horses].filter(h=>Number.isFinite(h.ratings?.prime_power)).sort((a,b)=>b.ratings.prime_power-a.ratings.prime_power);
 const ppScores=Object.fromEntries(pp.map(h=>[n(h),h.ratings.prime_power]));
 const ml=d.morning_line,ca=preview?.ca2,locked=rankCA2Locked(brisRace,brisRace.date);
 const models=[makeModel('ml','M/L',{...ml,decision:ml?.complete?'REFERENCE':'PARTIAL'}),makeModel('pp','Prime Power',{order:pp.map(n),decision:pp.length===field.length?'REFERENCE':'PARTIAL'}),makeModel('rr','RR',rrModel),makeModel('bc','Contender',bcModel),makeModel('ca','CA-2',ca),makeModel('combo','Combined',combined)];
 const rrOrder=order(rr),bcOrder=order(bc);
 const context=combined?.rule?.winner&&combined.rule.winner!=='RR'?contextualTrace(brisRace,rrOrder,combined.rule.winner):null;
 const standalone=trace(ca,rrOrder,ca?.fallback_input?.status==='RECOVERED'?'Race Day preview (recovered profile)':'Standalone CA-2');
 const gate=combined?.decision==='VALIDATION_NEEDED'&&rr.decision==='RATEABLE'&&bc.decision==='RATEABLE'&&locked.decision==='RATEABLE'&&preview?.validationCA2?.decision==='RATEABLE'&&[rrOrder,bcOrder,order(locked),order(combined)].every(a=>full(a,field));
 const rosterMismatch=['MISMATCH','UNVERIFIED_ROSTER'].includes(d.starter_audit?.status);
 const pending=brisRace.horses.filter(h=>!activeRunner(h)&&h.odds!=='SCR').map(h=>({n:n(h),name:h.name,status:h.entry_status??'Not confirmed'}));
 const prediction=gate&&!rosterMismatch&&!d.race?.cancelled?predict({raceKey:[d.race.track,d.race.date,d.race.number],segment:combined.segment,baselineDecision:'RATEABLE',
  // These flags validate the in-memory comparison only. The displayed result is
  // always conditional, never a frozen forward selection or verified official field.
  verifiedField:true,verifiedSource:true,baselineParity:true,field:rrOrder,rr:rrOrder,contender:bcOrder,pp:pp.map(n),ppScores,baseline:order(combined),context}):{version:VERSION,status:'WITHHELD',reason:rosterMismatch?'Starter roster needs review':d.race?.cancelled?'Race cancelled':'Complete RATEABLE RR, Contender, locked CA-2 and Combined required',baseline:null,candidate:null,trigger:null};
 const rows=horses.map(h=>{
  const p=n(h),a=rr.rankings.find(x=>n(x)===p),b=bc.rankings.find(x=>n(x)===p);
  const ranks=Object.fromEntries(models.map(m=>[m.id,m.order.includes(p)?m.order.indexOf(p)+1:null]));
  const all=['rr','bc','ca','combo'].map(k=>ranks[k]).filter(Number.isFinite);
  const numeric=ml?.rankings?.find(x=>n(x)===p)?.ml??null;
  return {n:p,name:h.name,ml:numeric,ranks,span:all.length>=2?Math.max(...all)-Math.min(...all):null,mlDelta:ranks.ml!=null&&ranks.combo!=null?ranks.ml-ranks.combo:null,
   scores:{pp:ppScores[p]??null,rr:a?.score??null,bc:b?.score??null},contributions:{rr:a?.feature_contributions? [...a.feature_contributions,a.trend_adjustment??0]:null,bc:b?.feature_contributions?[...b.feature_contributions,b.trend_adjustment??0]:null},
   style:h.ratings?.run_style??null,quirin:h.ratings?.quirin_points??null,lines:(h.ratings?.lines??[]).filter(l=>typeof l.date==='string'&&l.date<brisRace.date).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5).map(l=>({date:l.date,surface:l.surface,e1:l.e1,e2:l.e2,late:l.late,speed:l.speed,page:l.source?.page,call:l.source?.ca2_calls?.status??'Unavailable'}))};
 });
 return {available:true,race:d.race,models,rows,pending,rosterStatus:d.starter_audit?.status??'NOT_PROVIDED',prediction,standalone,context,rule:combined?.rule??null,segment:combined?.segment??(brisRace.surface+' '+(brisRace.distance_furlongs>=8?'route':'sprint')),diagnostics:ca2PassDiagnostics(brisRace,ca,rrModel),featureNames:[...MODEL.features,'matched speed trend'].map(pretty)};
}
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const picks=o=>(o??[]).slice(0,4).map(p=>'#'+esc(p)).join(' → ')||'—';
const rank=(o,p)=>o.includes(p)?o.indexOf(p)+1:'—';
function traceHtml(t,p){
 if(!t)return '<div class="tiny muted">No complete decision trace available.</div>';
 const sum=t.fp1.indexOf(p)+t.rs3.indexOf(p)+2;
 return '<div class="small"><b>'+esc(({calendar90:'Combined · 90-day recency',calendar45:'Combined · 45-day recency',weighted5:'Combined · weighted five starts'})[t.method]??t.method)+'</b> · FP1 #'+rank(t.fp1,p)+' · RS3 #'+rank(t.rs3,p)+' · rank sum '+sum+' · gate '+(t.gate.includes(p)?'Yes':'No')+' ('+fmt(t.gateScores[p],3)+') · winner #'+esc(t.baselineOrder[0])+'</div>';
}
export function mountPaceDecisionReview(host,data){
 // Preserve a horse/mode only within the same race identity. Never keep stale rows.
 const identity=JSON.stringify(data.race??{}),retained=host.dataset.raceIdentity===identity?host.querySelector('#pdr-horse')?.value:null,mode=host.dataset.raceIdentity===identity?host.querySelector('#pdr-mode')?.value:'rank';
 const sort=host.dataset.raceIdentity===identity?host.querySelector('#pdr-sort')?.value:'combo';
 host.dataset.raceIdentity=identity;
 if(!data.available){host.innerHTML='<div class="note small">'+esc(data.reason)+'</div>';return;}
 const {models,rows,prediction}=data;
 host.innerHTML='<div class="tiny muted" role="status">'+esc(data.race.track)+' · '+esc(data.race.date)+' · Race '+esc(data.race.number)+' · '+esc(data.segment)+' · '+rows.length+' active runners. PP-based conditional comparison; verify field and surface. No rankings, wagers or historical records changed.</div>'+
 (data.pending.length?'<div class="note small">Excluded / not admitted: '+data.pending.map(h=>'#'+esc(h.n)+' '+esc(h.name)+' ('+esc(h.status)+')').join('; ')+'</div>':'')+
 '<div class="small" style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0"><label>Display <select id="pdr-mode"><option value="rank">Ranks</option><option value="score">Model scores</option><option value="gap">Score gap to leader</option></select></label><label>Sort <select id="pdr-sort">'+models.map(m=>'<option value="'+m.id+'">'+esc(m.label)+'</option>').join('')+'<option value="span">Rank disagreement</option><option value="program">Program</option></select></label></div>'+
 '<div id="pdr-grid" style="overflow-x:auto"></div><div id="pdr-status" class="small muted" style="margin:8px 0"></div>'+
 '<div class="note small"><b>Frozen Combined research — not Race Day selections</b><div id="pdr-correction"></div></div>'+
 '<label class="small" style="display:block;margin:10px 0">Horse detail <select id="pdr-horse">'+rows.map(h=>'<option value="'+esc(h.n)+'">#'+esc(h.n)+' '+esc(h.name)+'</option>').join('')+'</select></label><div id="pdr-detail"></div>';
 const q=id=>host.querySelector('#pdr-'+id),display=q('mode'),sorter=q('sort'),horse=q('horse');
 if(['rank','score','gap'].includes(mode))display.value=mode;
 if([...models.map(m=>m.id),'span','program'].includes(sort))sorter.value=sort;
 horse.value=rows.some(h=>h.n===retained)?retained:(models.find(m=>m.id==='combo').order[0]??rows[0].n);
 const updateGrid=()=>{
  const key=sorter.value,m=display.value,ordered=[...rows].sort((a,b)=>(key==='span'?(b.span??-1)-(a.span??-1):key==='program'?0:(a.ranks[key]??Infinity)-(b.ranks[key]??Infinity))||a.n.localeCompare(b.n,undefined,{numeric:true}));
  const best=Object.fromEntries(['pp','rr','bc'].map(k=>[k,Math.max(...rows.map(h=>h.scores[k]??-Infinity))]));
  const cell=(h,k)=>{if(m==='rank'||!['pp','rr','bc'].includes(k))return esc(h.ranks[k]);const v=h.scores[k];return fmt(Number.isFinite(v)?m==='gap'?best[k]-v:v:null,k==='pp'?1:3);};
  q('grid').innerHTML='<table class="pace-comparison-table"><thead><tr><th>Horse</th>'+models.map(z=>'<th>'+esc(z.label)+(m!=='rank'&&['pp','rr','bc'].includes(z.id)?(m==='gap'?' gap':' score'):' rank')+'</th>').join('')+'<th>Spread</th><th>M/L − Combo</th></tr></thead><tbody>'+ordered.map(h=>'<tr><td><button class="secondary small" type="button" data-review-horse="'+esc(h.n)+'">#'+esc(h.n)+' '+esc(h.name)+'</button></td>'+models.map(z=>'<td>'+cell(h,z.id)+'</td>').join('')+'<td>'+esc(h.span)+'</td><td>'+esc(h.mlDelta)+'</td></tr>').join('')+'</tbody></table>';
  q('grid').querySelectorAll('[data-review-horse]').forEach(b=>b.onclick=()=>{horse.value=b.dataset.reviewHorse;updateDetail();});
 };
 q('status').innerHTML=models.map(z=>esc(z.label)+': '+esc(z.decision==='VALIDATION_NEEDED'?'Validation needed':z.decision)+(z.reason?' — '+esc(z.reason):'')).join(' · ')+'<div class="tiny">Spread = highest minus lowest model rank (RR/Contender/CA-2/Combined). Positive M/L − Combo = ranked higher by Combined. Scores have different scales; compare only within a model. PASS rankings are provisional.</div>';
 q('correction').innerHTML=prediction.status==='EVALUATED'?'<div>Current Combined: '+picks(prediction.baseline)+'</div><div>Conditional candidate: '+picks(prediction.candidate)+'</div><div>'+esc(prediction.trigger==='CA2_EXACT_SUM_TIE_RS3'?'Change: exact FP1 + RS3 rank-sum tie; RS3 favors the other eligible winner.':prediction.trigger==='PP_CLOSE_RR_CONTENDER'?'Change: Prime Power third/fourth gap ≤ 0.7; RR and Contender favor fourth.':'No qualifying change.')+'</div><div class="tiny muted">Research only; not a recorded or settled forward prediction.</div>':'<div>Withheld: '+esc(prediction.reason)+'</div>';
 function updateDetail(){
  const h=rows.find(x=>x.n===horse.value)??rows[0];
  const table=(head,body)=>'<div style="overflow-x:auto"><table class="pace-comparison-table"><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  q('detail').innerHTML='<h4>#'+esc(h.n)+' '+esc(h.name)+'</h4><div class="small">M/L '+esc(h.ml)+' · Run style '+esc(h.style)+' · Quirin '+esc(h.quirin)+'</div>'+
  traceHtml(data.standalone,h.n)+(data.context?traceHtml(data.context,h.n):'')+
  (data.diagnostics.find(x=>x.n===h.n)?'<div class="note small">CA-2 PASS: '+esc(data.diagnostics.find(x=>x.n===h.n).reasons.join('; '))+'</div>':'')+
  '<details open><summary>Recent Brisnet pace lines</summary>'+table(['Date','Surface','E1','E2','LP','Speed','Page','Call evidence'],h.lines.map(l=>[l.date,l.surface,l.e1,l.e2,l.late,l.speed,l.page,l.call]))+'</details>'+
  '<details><summary>RR and Contender score contributions</summary>'+table(['Component','RR','Contender'],[...data.featureNames.map((name,j)=>[name,fmt(h.contributions.rr?.[j]),fmt(h.contributions.bc?.[j])]),['Total',fmt(h.scores.rr),fmt(h.scores.bc)]])+'</details>';
 }
 display.onchange=sorter.onchange=updateGrid;horse.onchange=updateDetail;updateGrid();updateDetail();
}
