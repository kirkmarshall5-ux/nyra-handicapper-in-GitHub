// Read-only view of the current Race Day inputs. No persistence, wagering or ranking writes.
import {activeRunner} from './active-field.js';
import {rankBrisnetResearch} from './brisnet-research.js';
import {rankBrisnetModels} from './brisnet-models.js';
import {rankCA2Locked} from './ca2-raceday.js';
import {ca2PassDiagnostics} from './ca2-pass-diagnostics.js';
import {profile,parse,parseLegacyLocked,ca2VerifiedFallbackProfile} from './ca2-profile.mjs';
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
 const z=recalculate(rr,profiles),t=trace(z,rr,method);return t?{...t,profiles}:null;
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
 let standalone=trace(ca,rrOrder,ca?.fallback_input?.status==='RECOVERED'?'Race Day preview (recovered profile)':'Standalone CA-2');
 if(standalone){
  const profiles=Object.fromEntries(horses.map(h=>{const lines=h.ratings?.lines??[],p=profile(lines,brisRace.date,parseLegacyLocked)||(ca?.fallback_input?.status==='RECOVERED'?ca2VerifiedFallbackProfile(lines,brisRace.date):null);return [n(h),p];}).filter(([,p])=>p));
  const check=recalculate(rrOrder,profiles);
  if(check.decision==='RATEABLE'&&same(check.order,ca.order)&&same(check.fp1,ca.fp1)&&same(check.rs3,ca.rs3))standalone={...standalone,profiles};
 }
 const gate=combined?.decision==='VALIDATION_NEEDED'&&rr.decision==='RATEABLE'&&bc.decision==='RATEABLE'&&locked.decision==='RATEABLE'&&preview?.validationCA2?.decision==='RATEABLE'&&[rrOrder,bcOrder,order(locked),order(combined)].every(a=>full(a,field));
 const rosterMismatch=['MISMATCH','UNVERIFIED_ROSTER'].includes(d.starter_audit?.status);
 const pending=brisRace.horses.filter(h=>!activeRunner(h)&&h.odds!=='SCR').map(h=>({n:n(h),name:h.name,status:h.entry_status??'Not confirmed'}));
 const scratched=[...brisRace.horses.filter(h=>h.odds==='SCR').map(h=>({n:n(h),name:h.name})),...(brisRace.predeclared_scratches??[]).map(h=>({n:String(h.program??h.n??''),name:h.name}))].filter((h,i,a)=>a.findIndex(x=>x.n===h.n)===i);
 const prediction=gate&&!rosterMismatch&&!d.race?.cancelled?predict({raceKey:[d.race.track,d.race.date,d.race.number],segment:combined.segment,baselineDecision:'RATEABLE',
  // These flags validate the in-memory comparison only. The displayed result is
  // always conditional, never a frozen forward selection or verified official field.
  verifiedField:true,verifiedSource:true,baselineParity:true,field:rrOrder,rr:rrOrder,contender:bcOrder,pp:pp.map(n),ppScores,baseline:order(combined),context}):{version:VERSION,status:'WITHHELD',reason:rosterMismatch?'Starter roster needs review':d.race?.cancelled?'Race cancelled':'Complete RATEABLE RR, Contender, locked CA-2 and Combined required',baseline:null,candidate:null,trigger:null};
 const rows=horses.map(h=>{
  const p=n(h),a=rr.rankings.find(x=>n(x)===p),b=bc.rankings.find(x=>n(x)===p);
  const ranks=Object.fromEntries(models.map(m=>[m.id,m.order.includes(p)?m.order.indexOf(p)+1:null]));
  const all=['rr','bc','ca','combo'].map(k=>ranks[k]).filter(Number.isFinite);
  const numeric=ml?.rankings?.find(x=>n(x)===p)?.ml??null;
  return {n:p,name:h.name,ml:numeric,ranks,span:all.length>=2?Math.max(...all)-Math.min(...all):null,mlDelta:ranks.ml!=null&&all.length?Math.max(...all.map(rank=>Math.abs(rank-ranks.ml))):null,
   scores:{pp:ppScores[p]??null,rr:a?.score??null,bc:b?.score??null},contributions:{rr:a?.feature_contributions? [...a.feature_contributions,a.trend_adjustment??0]:null,bc:b?.feature_contributions?[...b.feature_contributions,b.trend_adjustment??0]:null},
   style:h.ratings?.run_style??null,quirin:h.ratings?.quirin_points??null,lines:(h.ratings?.lines??[]).filter(l=>typeof l.date==='string'&&l.date<brisRace.date).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5).map(l=>({date:l.date,surface:l.surface,e1:l.e1,e2:l.e2,late:l.late,speed:l.speed,page:l.source?.page,call:l.source?.ca2_calls?.status??'Unavailable'}))};
 });
 return {available:true,race:d.race,models,rows,pending,scratched,rosterStatus:d.starter_audit?.status??'NOT_PROVIDED',prediction,standalone,context,caRecovered:ca?.fallback_input?.status==='RECOVERED',rule:combined?.rule??null,segment:combined?.segment??(brisRace.surface+' '+(brisRace.distance_furlongs>=8?'route':'sprint')),diagnostics:ca2PassDiagnostics(brisRace,ca,rrModel),featureNames:[...MODEL.features,'matched speed trend'].map(pretty)};
}
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const picks=o=>(o??[]).slice(0,4).map(p=>'#'+esc(p)).join(' → ')||'—';
const rank=(o,p)=>o.includes(p)?o.indexOf(p)+1:null;
const modelStatus=m=>m.decision==='RATEABLE'||m.decision==='VALIDATION_NEEDED'?'provisionally rated':m.decision==='PASS'&&m.order.length?'PASS · partial ranks':m.decision;
const ruleLabel={calendar90:'CA-2 calendar90',calendar45:'CA-2 calendar45',weighted5:'CA-2 weighted5',RR:'RR',PP:'Prime Power'};
const css=`
#paceDecisionReview{color-scheme:light;--pdr-ink:#1b2d3a;--pdr-muted:#526676;--pdr-line:#d8e1e4;--pdr-accent:#087568;--pdr-soft:#e7f5f0;--pdr-warn:#fff2d8;background:#edf2f3;color:var(--pdr-ink);font:15px/1.45 system-ui,sans-serif;padding:12px;border-radius:12px}
#paceDecisionReview *{box-sizing:border-box}
#paceDecisionReview .pdr-panel{background:#fff;border:1px solid var(--pdr-line);border-radius:12px;padding:16px;margin:0 0 12px;min-width:0}
#paceDecisionReview h2{font-size:19px;line-height:1.3;margin:0 0 8px;color:var(--pdr-ink)}
#paceDecisionReview h3{font-size:16px;line-height:1.35;margin:12px 0 7px;color:var(--pdr-ink)}
#paceDecisionReview p{margin:6px 0 10px}
#paceDecisionReview small,#paceDecisionReview .pdr-muted{color:var(--pdr-muted);font-size:12px}
#paceDecisionReview .pdr-title{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
#paceDecisionReview .pdr-title h2{margin:0}
#paceDecisionReview .pdr-toolbar,#paceDecisionReview .pdr-chips{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}
#paceDecisionReview .pdr-toolbar label,#paceDecisionReview .pdr-title label{display:grid;gap:4px;color:var(--pdr-muted);font-size:13px}
#paceDecisionReview button,#paceDecisionReview select{width:auto;max-width:100%;font:inherit;min-height:42px;border:1px solid #b7c8cd;background:white;color:var(--pdr-ink);border-radius:6px;padding:8px;cursor:pointer}
#paceDecisionReview button:focus-visible,#paceDecisionReview select:focus-visible{outline:3px solid #2b8d9d;outline-offset:2px}
#paceDecisionReview button[aria-pressed=true]{border-color:var(--pdr-accent);background:var(--pdr-soft);color:var(--pdr-accent);font-weight:650}
#paceDecisionReview .pdr-note{background:#f5f8f8;border-left:3px solid var(--pdr-accent);padding:10px 12px;margin:10px 0;overflow-wrap:anywhere}
#paceDecisionReview .pdr-caution,#paceDecisionReview .pdr-warn{background:var(--pdr-warn);color:#80500d}
#paceDecisionReview .pdr-caution{border-color:#c39037;color:var(--pdr-ink)}
#paceDecisionReview .pdr-chip{display:inline-block;font-size:12px;background:#f4f7f7;border:1px solid var(--pdr-line);border-radius:5px;padding:5px 9px}
#paceDecisionReview .pdr-chip.pdr-warn{background:var(--pdr-warn)}
#paceDecisionReview .pdr-scroll{overflow:auto;max-width:100%}
#paceDecisionReview table{width:100%;border-collapse:collapse;table-layout:auto;font:inherit;font-variant-numeric:tabular-nums;color:var(--pdr-ink)}
#paceDecisionReview th,#paceDecisionReview td{padding:10px 7px;border-bottom:1px solid var(--pdr-line);text-align:right;white-space:nowrap;vertical-align:middle}
#paceDecisionReview th{color:var(--pdr-muted);background:#fff;font-size:12px;position:static;text-transform:none;letter-spacing:0}
#paceDecisionReview th:first-child,#paceDecisionReview td:first-child{text-align:left}
#paceDecisionReview .pdr-rank-table td:first-child,#paceDecisionReview .pdr-rank-table th:first-child{position:sticky;left:0;background:#fff;z-index:1;white-space:normal;min-width:145px}
#paceDecisionReview .pdr-rank-table td button{font-size:14px;min-height:36px;background:transparent;border:1px solid transparent;text-align:left;padding:3px 5px;white-space:normal}
#paceDecisionReview tr.pdr-selected,#paceDecisionReview tr.pdr-selected td:first-child{background:#e9f3fa}
#paceDecisionReview .pdr-rank{display:inline-block;min-width:27px;padding:3px 5px;text-align:center;border-radius:5px;background:#f1f4f5}
#paceDecisionReview .pdr-top{color:#065c4c;background:var(--pdr-soft);font-weight:650}
#paceDecisionReview .pdr-combo{border-left:2px solid #daba6c}
#paceDecisionReview .pdr-warn{font-weight:650}
#paceDecisionReview .pdr-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
#paceDecisionReview .pdr-pill{background:#eef4f4;border-radius:6px;padding:8px 11px;min-width:92px}
#paceDecisionReview .pdr-pill b{display:block;font-size:20px}
#paceDecisionReview .pdr-track{min-width:110px;width:140px}
#paceDecisionReview .pdr-line{background:#dfe8e8;border-radius:4px;height:5px;position:relative}
#paceDecisionReview .pdr-dot{position:absolute;background:var(--pdr-accent);height:10px;width:10px;top:-2.5px;margin-left:-5px;border-radius:50%}
#paceDecisionReview .pdr-bar{height:12px;background:#e0eaed;border-radius:4px;overflow:hidden}
#paceDecisionReview .pdr-bar i{display:block;height:100%;background:#397d9a}
#paceDecisionReview .pdr-pace{display:grid;grid-template-columns:70px 1fr 48px;align-items:center;gap:8px;margin:8px 0}
#paceDecisionReview .pdr-diff{display:grid;grid-template-columns:minmax(110px,1fr) 1fr 70px;gap:8px;align-items:center;margin:8px 0;font-size:13px}
#paceDecisionReview .pdr-axis{height:12px;background:#edf1f2;position:relative;border-radius:3px}
#paceDecisionReview .pdr-axis:before{content:'';position:absolute;left:50%;height:100%;width:1px;background:#738b98}
#paceDecisionReview .pdr-axis i{position:absolute;height:100%;border-radius:3px}
#paceDecisionReview summary{cursor:pointer;color:var(--pdr-accent);font-weight:600;padding:8px 0}
#paceDecisionReview details{background:#fff;border:0}
@media(max-width:760px){#paceDecisionReview{padding:6px}#paceDecisionReview .pdr-panel{padding:11px}#paceDecisionReview .pdr-grid{grid-template-columns:1fr}#paceDecisionReview th,#paceDecisionReview td{padding:7px 5px}#paceDecisionReview .pdr-rank-table td:first-child{min-width:117px;max-width:155px}#paceDecisionReview .pdr-toolbar label{max-width:100%}#paceDecisionReview .pdr-track{width:95px;min-width:95px}}
`;
const stat=(a,b)=>'<div class="pdr-pill"><small>'+esc(a)+'</small><b>'+esc(b)+'</b></div>';
const table=(head,body)=>'<div class="pdr-scroll"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
function traceHtml(t,p){
 if(!t)return '';
 const fp=rank(t.fp1,p),rs=rank(t.rs3,p),sum=fp+rs,gateSums=t.gate.map(n=>rank(t.fp1,n)+rank(t.rs3,n)),margin=Math.abs(gateSums[0]-gateSums[1]);
 return '<h3>'+esc(({calendar90:'Combined contextual CA-2 · 90-day recency',calendar45:'Combined contextual CA-2 · 45-day recency',weighted5:'Combined contextual CA-2 · weighted five starts'})[t.method]??t.method)+'</h3><div class="pdr-chips">'+stat('FP1 rank',fp)+stat('RS3 rank',rs)+stat('Ordinal sum',sum)+stat('Gate',t.gate.includes(p)?'Eligible':'Not eligible')+'</div><p>Winner-screen top two: '+picks(t.gate)+' · chosen #'+esc(t.baselineOrder[0])+'. '+(margin===0?'The eligible horses tie on rank sum; baseline breaks the tie using FP1.':'The eligible horses differ by '+margin+' ordinal points.')+'</p><small>Selected horse winner-screen score: '+fmt(t.gateScores[p],4)+'. Screen score is not a probability.</small>';
}
export function mountPaceDecisionReview(host,data){
 const identity=JSON.stringify(data.race??{}),sameRace=host.dataset.raceIdentity===identity,retained=sameRace?host.querySelector('#pdr-horse')?.value:null,sort=sameRace?host.querySelector('#pdr-sort')?.value:'program',scoreModel=sameRace?host.querySelector('#pdr-score-model')?.value:'pp';
 host.dataset.raceIdentity=identity;
 if(!data.available){host.innerHTML='<style>'+css+'</style><div class="pdr-panel">'+esc(data.reason)+'</div>';return;}
 const {models,rows,prediction}=data,core=models.filter(m=>['rr','bc','ca','combo'].includes(m.id)),find=p=>rows.find(h=>h.n===p),title=h=>'#'+h.n+' '+h.name;
 const listed=h=>'#'+esc(h.n)+' '+esc(h.name)+(h.status?' ('+esc(h.status)+')':'');
 const route=data.rule?'<div class="pdr-note"><b>Combined winner:</b> '+esc(ruleLabel[data.rule.winner]??data.rule.winner)+' · <b>Companions:</b> '+esc(ruleLabel[data.rule.companions]??data.rule.companions)+'</div>':'<div class="pdr-note pdr-caution"><b>Combined '+esc(modelStatus(models.find(m=>m.id==='combo')))+':</b> '+esc(models.find(m=>m.id==='combo').reason||'No complete ranking available')+'</div>';
 host.innerHTML='<style>'+css+'</style><section class="pdr-panel"><div class="pdr-title"><h2>'+esc(data.race.track)+' · R'+esc(data.race.number)+' · '+esc(data.segment)+' · '+esc(data.race.distance)+'</h2><small>'+rows.length+' active runners · '+esc(data.race.date)+'</small></div>'+
 '<div class="pdr-note pdr-caution" role="status"><b>Current loaded PP field · research only</b> — reflects current scratches, confirmed entries and race conditions. '+(data.rosterStatus==='MATCHES_SUPPLIED_ROSTER'?'Matches supplied roster.':'Verify official field and conditions.')+' No official finish is shown.</div>'+
 (data.scratched?.length?'<p><b>Scratched / excluded:</b> '+data.scratched.map(listed).join(' · ')+'</p>':'')+
 (data.pending.length?'<p><b>AE/MTO awaiting confirmation:</b> '+data.pending.map(listed).join(' · ')+'</p>':'')+
 '<div class="pdr-chips">'+core.map(m=>'<span class="pdr-chip '+(m.decision==='PASS'?'pdr-warn':'')+'" title="'+esc(m.reason??'')+'">'+esc(m.label+': '+modelStatus(m)+(m.id==='ca'&&data.caRecovered?' · recovered preview':''))+'</span>').join('')+'</div>'+route+
 '<div class="pdr-toolbar"><label>Sort runners <select id="pdr-sort"><option value="combo">Combined order</option><option value="span">Model disagreement</option><option value="mlgap">Morning Line disagreement</option><option value="program">Program number</option></select></label><label>Inspect horse <select id="pdr-horse">'+rows.map(h=>'<option value="'+esc(h.n)+'">'+esc(title(h))+'</option>').join('')+'</select></label></div>'+
 '<div id="pdr-grid" class="pdr-scroll"></div><p class="pdr-muted">Gap = highest minus lowest available RR, Contender, CA-2 and Combined rank. M/L Δ = largest absolute difference from Morning Line rank. Amber flags gaps of 4+ places. PASS ranks are provisional.</p></section>'+
 '<section class="pdr-panel"><div class="pdr-title"><h2>Score separation</h2><label>Model <select id="pdr-score-model"><option value="pp">Prime Power</option><option value="rr">RR</option><option value="bc">Contender</option></select></label></div><div id="pdr-score"></div></section>'+
 '<div class="pdr-grid"><section class="pdr-panel"><h2 id="pdr-horse-title"></h2><div id="pdr-detail"></div></section><section class="pdr-panel"><h2>CA-2 decision evidence</h2><div id="pdr-ca"></div></section></div>'+
 '<section class="pdr-panel"><h2>Brisnet pace &amp; speed</h2><div id="pdr-pace"></div></section><section class="pdr-panel"><h2>Frozen correction comparison</h2><div id="pdr-correction"></div></section><small>Current Race Day inputs only. No rankings, wagers or historical records changed.</small>';
 const q=id=>host.querySelector('#pdr-'+id),sorter=q('sort'),horse=q('horse'),score=q('score-model');
 if(['combo','span','mlgap','program'].includes(sort))sorter.value=sort;
 if(['pp','rr','bc'].includes(scoreModel))score.value=scoreModel;
 horse.value=rows.some(h=>h.n===retained)?retained:(models.find(m=>m.id==='combo').order[0]??models.find(m=>m.id==='rr').order[0]??rows[0].n);
 function updateGrid(){
  const key=sorter.value,ordered=[...rows].sort((a,b)=>(key==='span'?(b.span??-1)-(a.span??-1):key==='mlgap'?(b.mlDelta??-1)-(a.mlDelta??-1):key==='program'?0:(a.ranks.combo??a.ranks.rr??999)-(b.ranks.combo??b.ranks.rr??999))||a.n.localeCompare(b.n,undefined,{numeric:true}));
  q('grid').innerHTML='<table class="pdr-rank-table"><thead><tr><th>Horse</th>'+models.map(m=>'<th class="'+(m.id==='combo'?'pdr-combo':'')+'">'+esc(m.label)+'</th>').join('')+'<th>Gap</th><th>M/L Δ</th></tr></thead><tbody>'+ordered.map(h=>'<tr class="'+(h.n===horse.value?'pdr-selected':'')+'"><td><button type="button" aria-pressed="'+(h.n===horse.value)+'" data-review-horse="'+esc(h.n)+'">'+esc(title(h))+'</button></td>'+models.map(m=>'<td class="'+(m.id==='combo'?'pdr-combo':'')+'">'+(h.ranks[m.id]!=null?'<span class="pdr-rank '+(h.ranks[m.id]<=3?'pdr-top':'')+'">'+h.ranks[m.id]+'</span>':m.decision==='PASS'?'PASS':'—')+'</td>').join('')+'<td class="'+(h.span>=4?'pdr-warn':'')+'">'+esc(h.span)+'</td><td class="'+(h.mlDelta>=4?'pdr-warn':'')+'">'+esc(h.mlDelta)+'</td></tr>').join('')+'</tbody></table>';
  q('grid').querySelectorAll('[data-review-horse]').forEach(b=>b.onclick=()=>{horse.value=b.dataset.reviewHorse;drawHorse();});
 }
 function drawScore(){
  const m=models.find(x=>x.id===score.value),z=m.order.map(find).filter(h=>Number.isFinite(h?.scores[m.id])),dp=m.id==='pp'?1:4;
  if(!z.length){q('score').innerHTML='<p class="pdr-muted">Verified '+esc(m.label)+' scores unavailable.</p>';return;}
  const hi=z[0].scores[m.id],lo=z.at(-1).scores[m.id];
  q('score').innerHTML=(m.decision==='PASS'||m.decision==='PARTIAL'?'<p class="pdr-note pdr-caution">Partial score ranking; not rateable for the full field.</p>':'')+(m.id==='pp'&&z.length>1?'<p class="pdr-note"><b>Leader gap:</b> '+fmt(hi-z[1].scores[m.id],1)+' Prime Power points.</p>':'')+
  '<div class="pdr-scroll"><table><thead><tr><th>Rank / horse</th><th class="pdr-track">Field score scale</th><th>Score</th><th>Behind #1</th><th>Behind previous</th></tr></thead><tbody>'+z.map((h,i)=>{const v=h.scores[m.id],pos=hi===lo?50:Math.max(0,Math.min(100,100*(v-lo)/(hi-lo)));return '<tr class="'+(h.n===horse.value?'pdr-selected':'')+'"><td>'+esc((i+1)+' · '+title(h))+'</td><td class="pdr-track"><div class="pdr-line"><span class="pdr-dot" style="left:'+pos+'%"></span></div></td><td>'+fmt(v,dp)+'</td><td>'+fmt(Math.max(0,hi-v),dp)+'</td><td>'+fmt(i?z[i-1].scores[m.id]-v:null,dp)+'</td></tr>';}).join('')+'</tbody></table></div><small>Score scales are model-specific, not calibrated probabilities. Historical gap percentiles are not calculated for the current active field.</small>';
 }
 function drawHorse(){
  const h=find(horse.value)??rows[0];q('horse-title').textContent=title(h)+' · ranking drivers';
  let detail='<div class="pdr-chips">'+stat('M/L',h.ml)+stat('Rank span',h.span)+stat('M/L Δ',h.mlDelta)+'</div><p class="pdr-muted">Printed run style: '+esc(h.style)+' · Quirin points: '+esc(h.quirin)+'</p>';
  for(const id of ['rr','bc']){
   const m=models.find(x=>x.id===id),other=m.order.map(find).find(x=>x?.n!==h.n&&x.contributions[id]);
   if(!h.contributions[id]||!other){detail+='<h3>'+esc(m.label)+'</h3><p class="pdr-muted">Verified comparison unavailable.</p>';continue;}
   const diffs=data.featureNames.map((name,j)=>({name,a:h.contributions[id][j],b:other.contributions[id][j],v:h.contributions[id][j]-other.contributions[id][j]})),largest=[...diffs].sort((a,b)=>Math.abs(b.v)-Math.abs(a.v)).slice(0,5),max=Math.max(1e-9,...largest.map(x=>Math.abs(x.v)));
   detail+='<h3>'+esc(m.label)+' · compared with '+esc(title(other))+'</h3><small>Score '+fmt(h.scores[id],4)+' versus '+fmt(other.scores[id],4)+'</small>'+largest.map(x=>{const w=Math.abs(x.v)/max*50;return '<div class="pdr-diff"><span>'+esc(x.name)+'</span><div class="pdr-axis"><i style="left:'+(x.v>=0?50:50-w)+'%;width:'+w+'%;background:'+(x.v>=0?'#16806e':'#c38244')+'"></i></div><span>'+fmt(x.v,4)+'</span></div>';}).join('')+'<details><summary>All contribution differences</summary>'+table(['Input','Selected','Comparison','Δ'],diffs.map(x=>[x.name,fmt(x.a,4),fmt(x.b,4),fmt(x.v,4)]))+'</details>';
  }
  if(h.ranks.combo&&data.rule)detail+='<p class="pdr-note">Combined #'+h.ranks.combo+' uses '+esc(ruleLabel[h.ranks.combo===1?data.rule.winner:data.rule.companions]??(h.ranks.combo===1?data.rule.winner:data.rule.companions))+'. It does not average the displayed scores.</p>';
  q('detail').innerHTML=detail;
  const diagnostic=data.diagnostics.find(x=>x.n===h.n);
  q('ca').innerHTML=(traceHtml(data.standalone,h.n)+traceHtml(data.context,h.n))||'<p class="pdr-muted">Complete decision trace unavailable. '+esc(diagnostic?.reasons.join('; ')??models.find(m=>m.id==='ca').reason??'')+'</p>';
  const trace=data.context?.profiles?data.context:data.standalone,prof=trace?.profiles?.[h.n];
  let pace='';
  if(prof){
   const metrics=[['E1',5],['E2',6],['LP',3],['Speed',4]],max=Math.max(1,...Object.values(trace.profiles).flatMap(v=>metrics.map(([,i])=>v[i])).filter(Number.isFinite));
   pace+='<p>'+esc(trace===data.context?'Combined contextual profile':'Standalone CA-2 profile')+' · shared scale across this race.</p><div class="pdr-grid">'+metrics.map(([label,i])=>'<div class="pdr-pace"><span>'+label+'</span><div class="pdr-bar"><i style="width:'+Math.max(0,prof[i])/max*100+'%"></i></div><span>'+fmt(prof[i],1)+'</span></div>').join('')+'</div><small>Stretch position fraction '+fmt(prof[0],3)+' (lower = closer to front); stretch-to-finish gain '+fmt(prof[1],3)+' (positive = gained position).</small>';
  }
  if(h.lines.length){const max=Math.max(1,...rows.flatMap(x=>x.lines.map(l=>l.speed)).filter(Number.isFinite));pace+='<h3>Recent PP speed lines</h3>'+h.lines.filter(l=>Number.isFinite(l.speed)).map(l=>'<div class="pdr-pace"><span>'+esc(l.date.slice(5))+'</span><div class="pdr-bar"><i style="width:'+Math.max(0,l.speed)/max*100+'%"></i></div><span>'+fmt(l.speed,0)+'</span></div>').join('')+table(['Date','Surface','E1','E2','LP','Speed','PP page','Call evidence'],h.lines.map(l=>[l.date,l.surface,l.e1,l.e2,l.late,l.speed,l.page,l.call]));}
  q('pace').innerHTML=pace||'<p class="pdr-muted">Verified pace evidence unavailable.</p>';
  updateGrid();drawScore();
 }
 if(prediction.status==='EVALUATED'){
  const old=prediction.baseline,corrected=prediction.candidate,changed=!!prediction.trigger;
  const why=prediction.trigger==='CA2_EXACT_SUM_TIE_RS3'?'Exact CA-2 rank-sum tie: contextual RS3 selects the other eligible winner.':prediction.trigger==='PP_CLOSE_RR_CONTENDER'?'Prime Power third/fourth gap is within 0.7 points and both RR and Contender favor the fourth.':'Neither frozen correction changes the displayed order.';
  q('correction').innerHTML='<p class="pdr-note '+(changed?'pdr-caution':'')+'"><b>'+(changed?'Correction changes order':'No correction activates')+'</b> · '+esc(why)+'</p><div class="pdr-scroll"><table><thead><tr><th>Ranking</th><th>#1</th><th>#2</th><th>#3</th><th>#4</th></tr></thead><tbody>'+[['Current Combined',old],['Conditional candidate',corrected]].map(([label,z],i)=>'<tr><td>'+label+'</td>'+z.slice(0,4).map((p,j)=>'<td class="'+(i&&p!==old[j]?'pdr-warn':'')+'">#'+esc(p)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p class="pdr-muted">Frozen research comparison only; not a recorded or settled forward prediction.</p>';
 }else q('correction').innerHTML='<p class="pdr-muted">Withheld: '+esc(prediction.reason)+'</p>';
 sorter.onchange=updateGrid;score.onchange=drawScore;horse.onchange=drawHorse;drawHorse();
}
