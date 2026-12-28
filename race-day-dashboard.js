import {raceValidation,VALIDATION_LABEL} from './combined-validation.mjs';
import {rankCA2Locked as rankCA2,ca2InputVersion,CA2_CALLS_ID} from './ca2-raceday.js';
import {ca2PassDiagnostics} from './ca2-pass-diagnostics.js';
import {rankRRAdaptive,adaptiveNotice} from './rr-adaptive.js';
import {activeRunner} from './active-field.js';
import {rankTapetaNative} from './tapeta-native-adapter.mjs';
import {rankRRTapeta} from './rr-tapeta-adapter.js';
import {paperEligibility,paperTickets} from './paper-results.js';
import {modelEvidence} from './model-evidence-display.js?v=20261115-beyer';
import {ftsResearch} from './fts-research.js?v=20261118-fts-month';
// Shared rankings and paper settlement for matching race cards.
import {matchingCard} from './dual-pp-cards.js?v=20261018-dual1';
import {releaseRace} from './rankings-release.js?v=20261115-beyer';
import {rankContenders} from './contender-rankings.js?v=20261115-beyer';
import {rankBrisnetModels} from './brisnet-models.js?v=20261227-negative-speed';
import {rankBrisnetResearch} from './brisnet-research.js?v=20261113-status';
import {rankFinishers} from './finisher-inputs.js?v=20261115-beyer';
import {decodeTodayDistance} from './finisher-drf-distance.js?v=20261018-5316';

const active=h=>activeRunner(h);
const program=h=>String(h.n??'').trim().toUpperCase();
// Country suffixes and punctuation can differ between PP publishers. Word order cannot.
const name=h=>String(h.name??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const key=h=>name(h);
const field=r=>(r?.horses||[]).filter(active);
const distance=r=>Number.isFinite(r?.distance_furlongs)?r.distance_furlongs:decodeTodayDistance(r?.conditions?.primaryDistanceLine||r?.header||r?.dist).furlongs;
const compare=(a,b)=>program(a).localeCompare(program(b),undefined,{numeric:true});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={ca2:'CA-2',brisAdaptive:'RR Adaptive',brisContender:'Brisnet Contender',brisResearch:'Brisnet-RR',drfContender:'DRF Contender',drfV44c:'DRF V4.4c',brisTapeta:'Brisnet RR-Tapeta',brisTapetaNative:'Tapeta-Native',morningLine:'Morning Line'};
const modelIds=['brisContender','brisResearch','drfContender'];
const gridModelIds=['brisResearch','brisContender','drfContender'];
const providerFor=id=>(id==='ca2'||id.startsWith('bris'))?'BRISNET':'DRF';
export function morningLineNumber(value){
 const s=String(value??'').trim();
 if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
 const m=s.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
 return m&&Number(m[2])>0?Number(m[1])/Number(m[2]):Infinity;
}
function identityIssue(r){
 const rows=field(r);
 return !rows.length||rows.some(h=>!name(h))||new Set(rows.map(key)).size!==rows.length||new Set(rows.filter(h=>program(h)).map(program)).size!==rows.filter(h=>program(h)).length;
}
function sourceIssue(anchor,source){
 if(!source?.race)return source?.reason||'Matching PP not loaded';
 const r=source.race;
 if(!matchingCard(anchor,r)||Number(anchor.race)!==Number(r.race))return 'Race identity differs; excluded';
 if(identityIssue(anchor)||identityIssue(r))return 'Runner identities need verification; excluded';
 const aDistance=distance(anchor),bDistance=distance(r);
 if(anchor.surface!==r.surface||aDistance!=null&&bDistance!=null&&aDistance!==bDistance)return 'Race conditions differ; excluded';
 const a=field(anchor).map(key).sort(),b=field(r).map(key).sort();
 if(JSON.stringify(a)!==JSON.stringify(b))return 'Entrants or scratches differ; excluded';
 if(field(anchor).some(h=>{const other=field(r).find(x=>key(x)===key(h));return program(h)&&program(other)&&program(h)!==program(other);}))return 'Entrants or scratches differ; excluded';
 return null;
}
// Choose a single matching PP that actually contains morning-line quotes.
// Newer unpriced early editions must not hide a priced matching card.
export function selectMorningLineProvider({anchor,sources,preferredProvider='DRF',importedAt={}}){
 const candidates=['DRF','BRISNET'].filter(p=>!sourceIssue(anchor,sources[p])&&field(sources[p].race).some(h=>Number.isFinite(morningLineNumber(h.ml))));
 const stamp=p=>Date.parse(importedAt[p])||0;
 candidates.sort((a,b)=>stamp(b)-stamp(a)||(a===preferredProvider?-1:b===preferredProvider?1:0));
 return candidates[0]||preferredProvider;
}
export function morningLineForRunner(source,h){
 const matches=(source?.horses||[]).filter(x=>key(x)===key(h));
 if(matches.length!==1)return null;
 const found=matches[0];
 if(program(found)&&program(h)&&program(found)!==program(h))return null;
 return Number.isFinite(morningLineNumber(found.ml))?found.ml:null;
}
function forecast(id,r){
 if(id==='ca2'){
  const result=rankCA2(r,r.date);
  const horses=new Map(field(r).map(h=>[program(h),h]));
  return {...result,model_id:result.model_id,validation_status:'PENDING',rankings:(result.order||[]).map(n=>horses.get(String(n))).filter(Boolean)};
 }
 if(id==='brisContender')return rankBrisnetModels(r)?.contender||{rankings:[],decision:'HOLD',reason:'Brisnet source unavailable'};
 if(id==='brisAdaptive')return rankRRAdaptive(r)||{rankings:[],decision:'HOLD',reason:'Brisnet source unavailable'};
 if(id==='brisResearch')return rankBrisnetResearch(r)||{rankings:[],decision:'HOLD',reason:'Brisnet source unavailable'};
 if(id==='brisTapetaNative')return rankTapetaNative(r)||{rankings:[],decision:'HOLD',reason:'Synthetic Brisnet evidence unavailable'};
 if(id==='brisTapeta')return rankRRTapeta(r)||{rankings:[],decision:'HOLD',reason:'Synthetic Brisnet evidence unavailable'};
 const base=releaseRace({...r,horses:field(r)});
 if(id==='drfV44c'){
  const rated=base.runners.filter(h=>Number.isFinite(h.base_rating)&&!h.unrated_reason&&!(h.parser_blockers||[]).length);
  const provisional=base.decision==='PASS'&&rated.length&&rated.length<field(r).length?releaseRace({...r,horses:rated}):null;
  const rankings=(provisional?.decision==='RATEABLE'?provisional.rankings:base.rankings).map(h=>({...h,score:h.v44c_unrounded_score}));
  return {...base,rankings,reason:base.decision==='PASS'?`Provisional rankings for ${rankings.length} of ${field(r).length} active runners`:null};
 }
 return {...rankContenders(r,base,{displayPass:base.decision==='PASS'}),runners:base.runners};
}
function drfBlend(r){
 const horses=field(r),race={...r,horses};
 const fullControl=releaseRace(race),finisher=rankFinishers(race);
 const finisherNames=new Set(finisher.rankings.map(key));
 const common=horses.filter(h=>finisherNames.has(key(h)));
 const partial=common.length!==horses.length||fullControl.decision!=='RATEABLE';
 const control=partial&&common.length?releaseRace({...race,horses:common}):fullControl;
 if(control.decision!=='RATEABLE'||!common.length){
  return {decision:'PASS',reason:'No shared ratings from V4.4c and Finisher',rankings:[]};
 }
 const topFour=rankings=>new Map(rankings.slice(0,4).map((h,i)=>[key(h),{horse:h,points:4-i}]));
 const v=topFour(control.rankings),f=topFour(finisher.rankings);
 const cr=new Map(control.rankings.map((h,i)=>[key(h),i+1])),fr=new Map(finisher.rankings.map((h,i)=>[key(h),i+1]));
 const eligible=control.rankings.filter(h=>fr.has(key(h)));
 const legacy=[...new Set([...v.keys(),...f.keys()])].map(id=>({horse:(v.get(id)||f.get(id)).horse,score:2*(v.get(id)?.points??0)+(f.get(id)?.points??0),controlPoints:v.get(id)?.points??0})).sort((a,b)=>b.score-a.score||b.controlPoints-a.controlPoints).slice(0,4);
 const selected=new Set(legacy.map(x=>key(x.horse)));
 const tail=eligible.filter(h=>!selected.has(key(h))).map(h=>({horse:h,score:null,order:2*cr.get(key(h))+fr.get(key(h)),control:cr.get(key(h))})).sort((a,b)=>a.order-b.order||a.control-b.control);
 return {
  decision:partial?'PASS':'RESEARCH',
  model_id:'DRF-V44C-FINISHER-2TO1-v1',
  coverage: {control:fullControl.rankings.map(h=>({n:program(h),name:h.name})),finisher:finisher.rankings.map(h=>({n:program(h),name:h.name}))},
  reason:partial?`Provisional rankings for ${common.length} of ${horses.length} active runners`:null,
  rankings:[...legacy,...tail].map(({horse,score},i)=>({rank:i+1,n:program(horse),name:horse.name,score}))
 };
}
function summarize(id,r,result,reason){
 const allowed=new Set(field(r).map(key)),rows=result?.rankings||[];
 if(!reason&&(new Set(rows.map(key)).size!==rows.length||rows.some(h=>!allowed.has(key(h))||field(r).some(x=>key(x)===key(h)&&program(x)&&program(h)&&program(x)!==program(h)))))reason='Forecast contains duplicate or unmatched runners; excluded';
 const rankings=reason?[]:rows.map((h,i)=>({rank:i+1,n:program(h),name:h.name,score:h.score??null}));
 return {id,label:labels[id],provider:providerFor(id),available:!reason,reason:reason||result?.reason||null,model_id:result?.model_id||null,adaptive:result?.adaptive??null,syntheticCoverage:result?.syntheticCoverage??null,validation_status:['brisTapeta','brisTapetaNative'].includes(id)?'PENDING':result?.validation_status||(result?.research_only?'PENDING':null),decision:reason?'UNAVAILABLE':result?.decision||'HOLD',status:result?.status||result?.ranking_status||null,recovery_status:result?.recovery_status||null,recovery_reasons:result?.recovery_reasons||[],override_decisions:result?.override_decisions||[],ranked:rankings.length,eligible:field(r).length,complete:!reason&&rankings.length===field(r).length&&rankings.length>0,unrated:reason?[]:modelEvidence(r,result).unranked.map(h=>({n:program(h),name:h.name,reasons:h.reasons})),rankings};
}
export function paperPlan(rankings,eligible=rankings,model={decision:'RATEABLE'}){
 const eligibility=paperEligibility({...model,rankings},eligible);
 return {available:eligibility.included,eligibility,reason:eligibility.reasons.join('; ')||null,tickets:eligibility.included?paperTickets(rankings):[],total_cost:eligibility.included?4:0};
}
export function buildRaceDashboard({anchor,sources,morningLineProvider='DRF',officialStarterRoster=null,officialStarterSource=null},ranker=forecast){
 morningLineProvider=selectMorningLineProvider({anchor,sources,preferredProvider:morningLineProvider});
 const starterAudit={status:'NOT_PROVIDED',source:officialStarterSource||null,missing:[],inactiveInPP:[],absentFromPP:[],unexpected:[],identityMismatch:[]};
 if(officialStarterRoster!==null){
  if(!Array.isArray(officialStarterRoster)||!officialStarterRoster.length||typeof officialStarterSource!=='string'||!officialStarterSource.startsWith('https://'))starterAudit.status='UNVERIFIED_ROSTER';
  else {
   const actual=field(anchor),byProgram=new Map(actual.map(h=>[program(h),h]));
   const official=new Map();let invalid=false;
   for(const h of officialStarterRoster){const p=String(h?.program??'').trim().toUpperCase(),n=name({name:h?.horse});if(!p||!n||official.has(p)){invalid=true;continue;}official.set(p,n);const active=byProgram.get(p);if(!active){starterAudit.missing.push(p);if((anchor?.horses||[]).some(h=>program(h)===p))starterAudit.inactiveInPP.push(p);else starterAudit.absentFromPP.push(p);}else if(name(active)!==n)starterAudit.identityMismatch.push(p);}
   for(const h of actual)if(!official.has(program(h)))starterAudit.unexpected.push(program(h));
   starterAudit.status=invalid?'UNVERIFIED_ROSTER':starterAudit.missing.length||starterAudit.unexpected.length||starterAudit.identityMismatch.length?'MISMATCH':'MATCHES_SUPPLIED_ROSTER';
  }
 }
 const checks=Object.fromEntries(['BRISNET','DRF'].map(p=>[p,sourceIssue(anchor,sources[p])]));
 const currentModelIds=anchor.surface==='Synth'?[...modelIds,'brisTapeta','brisTapetaNative']:modelIds;
 const models=[...currentModelIds,...(!checks.BRISNET&&ranker===forecast?['brisAdaptive','ca2']:[]),...(!checks.DRF&&ranker===forecast?['drfV44c']:[])].map(id=>{const p=providerFor(id),r=sources[p]?.race;
  return summarize(id,r,checks[p]?null:ranker(id,r),checks[p]);
 });
 const mlRace=sources[morningLineProvider]?.race,mlReason=checks[morningLineProvider]||null;
 // Stable source order resolves equal morning lines, matching the existing ML panel.
 const mlRows=mlReason?[]:field(mlRace).filter(h=>Number.isFinite(morningLineNumber(h.ml))).sort((a,b)=>morningLineNumber(a.ml)-morningLineNumber(b.ml)).map((h,i)=>({rank:i+1,n:program(h),name:h.name,ml:h.ml}));
 const ml={id:'morningLine',label:labels.morningLine,provider:morningLineProvider,available:!mlReason,reason:mlReason,ranked:mlRows.length,eligible:field(mlRace).length,rankings:mlRows,complete:!mlReason&&mlRows.length===field(mlRace).length};
 const primePower=checks.BRISNET?{}:Object.fromEntries(field(sources.BRISNET.race).map(h=>[key(h),h.ratings?.prime_power_display||(Number.isFinite(h.ratings?.prime_power)?h.ratings.prime_power.toFixed(1):null)]));
 const fts=Object.fromEntries(field(anchor).flatMap(h=>{
  const other=!checks.BRISNET?field(sources.BRISNET?.race).find(q=>key(q)===key(h)):null;
  const life=h.life_starts??h.lifeStarts;
  if(life!==0&&!(life==null&&(other?.life_starts??other?.lifeStarts)===0))return [];
  const evidence=other&&(other.life_starts??other.lifeStarts)===0?other:h;
  return [[key(h),ftsResearch({...evidence,life_starts:0},anchor)]];
 }));
 const blend=checks.DRF?null:drfBlend(sources.DRF.race);
 const maps=Object.fromEntries([...models,ml].map(m=>[m.id,new Map(m.rankings.map(h=>[key(h),h.rank]))]));
 const resolvedProgram=h=>{
  if(program(h))return program(h);
  const matches=[...models,ml].flatMap(m=>m.rankings.filter(x=>key(x)===key(h)&&program(x)).map(program));
  return new Set(matches).size===1?matches[0]:'';
 };
 const shortlistModelIds=models.some(m=>m.id==='brisAdaptive')?modelIds:currentModelIds;
 const shortlist=field(anchor).map(h=>({n:resolvedProgram(h),name:h.name,ranks:Object.fromEntries(Object.entries(maps).map(([id,map])=>[id,map.get(key(h))??null]))})).map(h=>({...h,top_four_models:shortlistModelIds.filter(id=>h.ranks[id]!=null&&h.ranks[id]<=4).length})).filter(h=>h.top_four_models>0||h.ranks.morningLine!=null&&h.ranks.morningLine<=4).sort((a,b)=>b.top_four_models-a.top_four_models||compare(a,b));
 const selected=new Set(shortlist.map(key));
 const remaining=field(anchor).filter(h=>!selected.has(key(h))).map(h=>({n:resolvedProgram(h),name:h.name,ranks:Object.fromEntries(Object.entries(maps).map(([id,map])=>[id,map.get(key(h))??null])),top_four_models:0})).filter(h=>shortlistModelIds.some(id=>h.ranks[id]!=null)).sort(compare);
 const visible=new Set([...shortlist,...remaining].map(key));
 const unranked=field(anchor).filter(h=>!visible.has(key(h))).map(h=>({n:program(h),name:h.name,ranks:Object.fromEntries(Object.entries(maps).map(([id,map])=>[id,map.get(key(h))??null])),top_four_models:0})).sort(compare);
 return {drf_blend:blend,fts_research:fts,has_fts:Object.keys(fts).length>0,prime_power:primePower,prime_power_numeric:checks.BRISNET?{}:Object.fromEntries(field(sources.BRISNET.race).map(h=>[key(h),h.ratings?.prime_power??null])),schema:'nyra-race-dashboard-v1',race:{track:anchor.track,date:anchor.date,number:anchor.race,surface:anchor.surface,distance:anchor.dist},field:field(anchor).map(h=>({n:program(h),name:h.name})),models,morning_line:ml,shortlist,remaining,unranked,starter_audit:starterAudit,issues:[...new Set(Object.values(checks).filter(Boolean))],display_issues:[...new Set(Object.entries(checks).filter(([p,issue])=>issue&&!(!sources[p]?.race&&!checks[p==='DRF'?'BRISNET':'DRF']&&/^Saved .+ does not match the selected .+\. Select its source or upload a matching card\.$/.test(issue))).map(([,issue])=>issue))],paper_plans:Object.fromEntries([...models,ml].map(m=>[m.id,{decision:m.decision||'REFERENCE',...paperPlan(m.rankings,field(anchor),['MISMATCH','UNVERIFIED_ROSTER'].includes(starterAudit.status)?{...m,available:false,reason:'Official starter roster mismatch or unverified roster; review the named starter audit.'}:m)}])),betting_enabled:false};
}
// Paper wagering display only; never changes model rankings or submits wagers.
export function pp60D15Plan(d){
 const stop=reason=>({tickets:[],total:0,reason});
 const rr=d.models?.find(m=>m.id==='brisResearch');
 const f=d.field||[], ids=f.map(program), ranks=rr?.rankings||[];
 if(d.demonstration||d.race?.cancelled||/steeple/i.test(d.race?.surface||'')||['MISMATCH','UNVERIFIED_ROSTER'].includes(d.starter_audit?.status))return stop('Race or field not verified for this calculation.');
 if(!rr?.available||!rr.complete||ranks.length!==f.length||f.length<2||d.has_fts||ids.some(n=>!/^\d+$/.test(n))||new Set(ids).size!==ids.length||new Set(ranks.map(program)).size!==ids.length||ranks.some(h=>!ids.includes(program(h))))return stop('Complete RR field and unambiguous betting interests required.');
 const first=program(ranks[0]),second=program(ranks[1]);
 const tickets=[{label:'Win #'+first,amount:2}];
 const base=reason=>({tickets,total:2,reason});
 if(!['Dirt','Turf','Synth'].includes(d.race?.surface))return base('Exacta research requires a recognized dirt, turf or synthetic surface.');
 const pp=f.map(h=>({n:program(h),rating:d.prime_power_numeric?.[key(h)]}));
 if(pp.some(h=>!Number.isFinite(h.rating)))return base('Complete numerical Prime Power ratings required for exactas.');
 pp.sort((a,b)=>b.rating-a.rating||a.n.localeCompare(b.n,undefined,{numeric:true}));
 const runner=pp.find(h=>h.n===second),rank=1+pp.filter(h=>h.rating>runner.rating).length,cutoff=Math.ceil(f.length*.6),deficit=pp[0].rating-runner.rating;
 const reason='RR #2: active PP rank '+rank+'/'+f.length+' (cutoff '+cutoff+'); deficit '+deficit.toFixed(1)+' points (max 15).';
 if(rank>cutoff||deficit>15+1e-9)return base(reason+' Exacta does not qualify.');
 const extra=pp.find(h=>h.n!==first&&h.n!==second);
 if(!extra)return base('No distinct Prime Power extra.');
 tickets.push({label:'Exacta '+first+' → '+second,amount:2},{label:'Exacta '+first+' → '+extra.n,amount:2});
 return {tickets,total:6,reason:reason+' Exacta qualifies.'};
}
// CA-2 Key 3 v1.0: preview only, no additional model qualification.
export function key3Plan(result, activePrograms){
 const pass=reason=>({decision:'PASS',reason,tickets:[],total:0});
 if(result?.decision!=='RATEABLE')return pass(result?.reason||'CA-2 unavailable');
 if(!Array.isArray(activePrograms)||!Array.isArray(result.order))return pass('Missing field or rankings');
 const valid=n=>/^\d+[A-Z]?$/.test(n);
 const a=activePrograms.map(String),o=result.order.map(String);
 if(a.length<4)return pass('At least four active runners required');
 if(a.length!==o.length||new Set(a).size!==a.length||new Set(o).size!==o.length||!a.every(valid)||!o.every(n=>a.includes(n)))return pass('Incomplete or inconsistent active field');
 return {decision:'RATEABLE',tickets:o.slice(1,4).map(second=>({first:o[0],second,amount:2})),total:6};
}
// Separate display-only tickets. No ranking, PASS, archive or formula changes.
export function combinedWagerPlan(result,activePrograms,coverage=1){
 const pass=reason=>({decision:'PASS',reason,tickets:[],total:0});
 if(result?.decision!=='VALIDATION_NEEDED')return pass(result?.reason||'Combined model unavailable');
 if(![1,2,3].includes(coverage))return pass('Invalid exacta coverage');
 const a=activePrograms.map(String),o=result.order??[];
 if(a.length<4||a.length!==o.length||new Set(a).size!==a.length||new Set(o).size!==o.length||a.some(n=>!/^\d+$/.test(n))||o.some(n=>!a.includes(n)))return pass('Complete field with unique uncoupled betting interests required');
 return {decision:'VALIDATION_NEEDED',tickets:[{label:'Win #'+o[0],amount:2},...o.slice(1,1+coverage).map(n=>({label:'Exacta '+o[0]+' → '+n,amount:2}))],total:2+2*coverage};
}
const winnerLabel={RR:'Brisnet RR',calendar90:'Chronological CA-2 (90-day)',calendar45:'Chronological CA-2 (45-day)',weighted5:'Chronological CA-2 (weighted five races)'};
const companionLabel={PP:'Prime Power','RR within four':'Brisnet RR (within CA-2 top four)','RR full field':'Brisnet RR (full field)'};
export function combinedSupport(result,d,ca){
 if(result?.decision!=='VALIDATION_NEEDED')return null;
 const first=result.order[0],all=d.field.map(program);
 const confirms=[];
 const complete=order=>Array.isArray(order)&&order.length===all.length&&new Set(order).size===all.length&&order.every(n=>all.includes(n));
 if(ca?.decision==='RATEABLE'&&complete(ca.order)&&ca.order[0]===first)confirms.push('Standalone CA-2');
 for(const [id,label] of [['brisResearch','Brisnet RR'],['brisContender','Brisnet Contender']]){
  const m=d.models.find(x=>x.id===id);
  if(id==='brisResearch'&&result.rule.winner==='RR')continue;
  const order=m?.rankings?.map(program);
  if(m?.available&&m.decision==='RATEABLE'&&complete(order)&&order[0]===first)confirms.push(label);
 }
 const pp=d.field.map(h=>({n:program(h),value:d.prime_power_numeric?.[key(h)]}));
 if(pp.every(h=>Number.isFinite(h.value))&&pp.length>1){pp.sort((a,b)=>b.value-a.value);if(pp[0].value>pp[1].value&&pp[0].n===first)confirms.push('Prime Power');}
 return {winner:winnerLabel[result.rule.winner],companion:companionLabel[result.rule.companions],first,second:result.order[1],confirms,rrWinner:result.rule.winner==='RR'};
}
export function combinedSupportNote(result,d,ca){
 const s=combinedSupport(result,d,ca);
 if(!s)return 'PASS — '+(result?.reason||'Combined unavailable');
 return [result.segment,s.winner+' · winner selection #'+s.first,s.companion+' · runner-up selection #'+s.second,s.confirms.length?'Also ranks #'+s.first+' first: '+s.confirms.join(', '):'No additional complete model ranks the winner selection first.',s.rrWinner?'':'Chronological variant results are tracked under Combined, not standalone CA-2.'].filter(Boolean).join(' | ');
}
// Dated research checkpoint, not live or forward-verified returns. Currency is never pooled.
// 333-race separate fallback-enabled common cohort, 2026-12-27; minimum 30 for track-specific display.
const combinedResearchTracks=Object.freeze({
 'Belmont Park':[94,210.6,161.3],'Churchill Downs':[17,-10.1,-34.9],'Del Mar':[15,75.0,63.8],
 'Delta Downs':[1,32.5,632.5],'Fair Grounds':[11,-32.8,-33.8],'Finger Lakes':[39,7.6,-11.8],
 'Gulfstream Park':[36,124.2,70.7],'Keeneland':[3,-46.5,-59.3],'Oaklawn Park':[10,21.5,-13.0],
 'Parx Racing':[8,8.9,-24.1],'Santa Anita Park':[4,125.6,64.4],'Tampa Bay Downs':[15,-72.0,-78.7],
 'Turfway Park':[44,138.6,90.9],'Woodbine':[36,-34.7,43.3]
});
export function combinedWagerHistory(track){
 const t=Object.keys(combinedResearchTracks).find(k=>k.toLowerCase()===String(track??'').trim().toLowerCase());
 const x=t&&combinedResearchTracks[t];
 if(x&&x[0]>=30)return {scope:t,races:x[0],roi2:x[1],roi3:x[2],smallSample:false};
 return {scope:'U.S. common cohort benchmark',races:297,roi2:103.9,roi3:68.9,smallSample:true,trackRaces:x?.[0]??0};
}
export function combinedWagerOptions(result,activePrograms){
 // The original three-companion control is exactly unchanged.
 const three=combinedWagerPlan(result,activePrograms,3);
 if(three.decision!=='VALIDATION_NEEDED')return {decision:'PASS',reason:three.reason,options:[]};
 const two=combinedWagerPlan(result,activePrograms,2);
 if(two.decision!=='VALIDATION_NEEDED')return {decision:'PASS',reason:two.reason,options:[]};
 const adjusted={...two,tickets:two.tickets.map((t,i)=>({...t,amount:i===0?2:3})),total:8};
 return {decision:'VALIDATION_NEEDED',options:[{name:'Combined 2',description:'Two exacta companions',...adjusted},{name:'Combined 3',description:'Three exacta companions',...three}]};
}
export function combinedWagersHtml(result,d,ca){
 const p=combinedWagerOptions(result,d.field.map(program));
 const support=combinedSupport(result,d,ca);
 const h=combinedWagerHistory(d.race?.track);
 const formatROI=n=>(n>=0?'+':'')+n.toFixed(1)+'%';
 const cards=p.decision==='VALIDATION_NEEDED'?'<div class="combined-wager-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;align-items:stretch">'+p.options.map((option,i)=>{
  const roi=i===0?h.roi2:h.roi3;
  return '<section class="combined-wager-card" aria-label="'+esc(option.name)+'" style="border:1px solid #d5ae54;border-radius:10px;padding:14px;min-width:0;display:flex;flex-direction:column"><h4 class="sectiontitle" style="margin:0">'+esc(option.name)+'</h4><p class="tiny muted" style="margin:4px 0 10px">'+esc(option.description)+'</p><div class="dashboard-tickets" style="width:100%;max-width:none;flex:1">'+option.tickets.map(t=>'<div><span>'+esc(t.label)+'</span><b>$'+t.amount.toFixed(2)+'</b></div>').join('')+'<div><b>Total wager</b><b>$'+option.total.toFixed(2)+'</b></div><div><span>Historical ROI</span><b class="'+(roi>=0?'good':'bad')+'">'+formatROI(roi)+'</b></div></div></section>';
 }).join('')+'</div><p class="tiny muted" style="margin-bottom:0">'+esc(h.scope)+' · '+h.races+' eligible races · research through Dec 26, 2026.'+(h.smallSample?' '+esc(d.race?.track??'Track')+': '+(h.trackRaces?h.trackRaces+' races (small sample).':'no qualifying research sample.'):'')+' Select one structure, not both. Historical returns are not guaranteed. Paper validation only.</p>':'<p>PASS — '+esc(p.reason)+'</p>';
 return '<section class="note combined-model-note" aria-label="Combined model support"><b>Combined model support:</b> '+esc(combinedSupportNote(result,d,ca))+(support?.rrWinner?'<span class="tiny muted" data-combined-rr-history>No verified matching RR history available.</span>':'')+'</section><section class="note" aria-label="Combined wagering strategy" style="margin-top:12px"><h3 class="sectiontitle">Combined Wagering Strategies</h3>'+cards+'</section>';
}

// Display only: a partial RR ranking may order rows, but never grants wagering eligibility.
export function sharedRaceOrder(d,combined,ca){
 const known=new Map(d.field.filter(h=>program(h)).map(h=>[program(h),key(h)]));
 const fromPrograms=order=>Array.isArray(order)&&order.length===known.size&&known.size===d.field.length&&new Set(order.map(String)).size===known.size&&order.every(n=>known.has(String(n)))?order.map(n=>known.get(String(n))):[];
 const rr=d.models.find(m=>m.id==='brisResearch');
 const candidates=[
  {id:'combinedValidation',label:'Combined',keys:combined?.decision==='VALIDATION_NEEDED'?fromPrograms(combined.order):[]},
  {id:'ca2',label:'CA-2',keys:ca?.decision==='RATEABLE'?fromPrograms(ca.order):[]},
  {id:'brisResearch',label:'Brisnet RR',keys:rr?.available?rr.rankings.map(key):[]}
 ];
 const source=candidates.find(x=>x.keys.length)||{id:null,label:'Program number',keys:[]};
 const ranks=new Map(source.keys.map((k,i)=>[k,i+1]));
 const rows=[...d.shortlist,...(d.remaining||[]),...(d.unranked||[])].sort((a,b)=>(ranks.get(key(a))??Infinity)-(ranks.get(key(b))??Infinity)||compare(a,b));
 const unable=(label,result,decision)=>label+': '+(result?.decision===decision?'Incomplete or inconsistent active-field ranking':(result?.decision==='PASS'?'PASS — ':'')+(result?.reason||'Ranking unavailable'));
 const skipped=[];
 if(source.id!=='combinedValidation')skipped.push(unable('Combined',combined,'VALIDATION_NEEDED'));
 if(source.id!=='combinedValidation'&&source.id!=='ca2')skipped.push(unable('CA-2',ca,'RATEABLE'));
 if(!source.id)skipped.push('Brisnet RR: '+(rr?.reason||'Ranking unavailable'));
 return {id:source.id,label:source.label,ranks,rows,fallbackReason:skipped.join(' · ')};
}
export function sharedOrderReuploadHint(brisRace,combined){
 // Existing locally saved older PPs lack operator proof. Never manufacture that
 // evidence or turn a valid PASS into a ranking merely to fill the grid.
 return brisRace&&combined?.decision==='PASS'&&combined.reason!=='Matching Brisnet PP required'&&ca2InputVersion(brisRace)!==CA2_CALLS_ID?'This saved Brisnet PP predates verified call capture. Re-upload the original Brisnet PDF and confirm scratches again to check Combined eligibility; PASS rules still apply.':'';
}
export function ftsResearchLine(f){
 const p=f.pedigree,t=f.trainer,w=f.workouts||{};
 const ped=p?'PED '+p.score.toFixed(1)+(p.flag||''):f.pedigree_status==='TAPETA_UNVALIDATED'?'PED — (Tapeta untested)':f.pedigree_status==='REUPLOAD_REQUIRED'?'PED — (re-upload Brisnet PP)':'PED —';
 return [f.birth_month?'Born '+f.birth_month:null,ped,t?t.category+': '+t.win_pct+'% / '+t.starts:'Trainer debut: unavailable',w.percentile==null?'WORK —':'WORK '+Math.round(w.percentile)+'/100 ('+w.compared+' works)',w.latest_days==null?'Recent works unavailable':w.count30+' in 30d · latest '+w.latest_days+'d ago'].filter(Boolean).join(' | ');
}
// Shared calculation for the Race Day preview and reconciled historical capture.
export function combinedValidationForDashboard(d,brisRace,ca2){
 return raceValidation({race:brisRace,ca2,rr:d.models.find(m=>m.id==='brisResearch'),starterAudit:d.starter_audit,demonstration:d.demonstration,cancelled:d.race?.cancelled,sourceMatched:!!d.models.find(m=>m.id==='brisResearch')?.available,todayDistance:distance(brisRace)});
}
export function dashboardHtml(d,selected='brisResearch',preview=null){
 const compact=preview!==null&&preview.compact!==false, ca=preview?.ca2, caRanks=new Map((ca?.decision==='RATEABLE'?ca.order??[]:[]).flatMap((n,i)=>{const h=d.field.find(h=>program(h)===String(n).trim().toUpperCase());return h?[[key(h),i+1]]:[];}));
 const caPass=ca2PassDiagnostics(preview?.brisRace,ca,d.models.find(m=>m.id==='brisResearch'));
 const caPassHtml=caPass.length?`<ul class="tiny" aria-label="CA-2 PASS details">${caPass.map(h=>`<li><b>#${esc(h.n)} ${esc(h.name)}</b>: ${h.reasons.map(esc).join('; ')}</li>`).join('')}</ul>`:'';
 const ftsCell=h=>{
  const f=d.fts_research?.[key(h)];if(!f)return '—';
  const ped=f.pedigree?f.pedigree.score.toFixed(1)+f.pedigree.flag:f.pedigree_status==='TAPETA_UNVALIDATED'?'— (Tapeta untested)':f.pedigree_status==='REUPLOAD_REQUIRED'?'— (re-upload Brisnet PP)':'—';
  const t=f.trainer,w=f.workouts;
  const trainer=t?`${t.category}: ${t.win_pct}% / ${t.starts}`:'Trainer debut: unavailable';
  const work=w.percentile===null?'WORK —':`WORK ${Math.round(w.percentile)}/100 (${w.compared} ${w.compared===1?'work':'works'})`;
  const recency=w.latest_days===null?'Recent works unavailable':`${w.count30} in 30d · latest ${w.latest_days}d ago`;
  return `<div class="fts-research-cell"><b>${f.birth_month?`(${esc(f.birth_month)}) `:''}PED ${esc(ped)}</b><span>${esc(trainer)}</span><span>${esc(work)} · ${esc(recency)}</span></div>`;
 };
 const hasAdaptive=d.models.some(m=>m.id==='brisAdaptive');
 const currentGridIds=hasAdaptive?['brisResearch','brisAdaptive',...(d.models.some(m=>m.id==='brisTapeta')?['brisTapeta']:[]),...(d.models.some(m=>m.id==='brisTapetaNative')?['brisTapetaNative']:[]),'brisContender',...(d.models.some(m=>m.id==='drfContender'&&m.available)?['drfContender']:[])]:d.models.some(m=>m.id==='brisTapeta')?['brisResearch','brisTapeta',...(d.models.some(m=>m.id==='brisTapetaNative')?['brisTapetaNative']:[]),'brisContender','drfContender']:gridModelIds;
 const adaptiveModel=d.models.find(m=>m.id==='brisAdaptive');
 const adaptive=adaptiveModel?.adaptive;
 const notice=adaptiveNotice(d.models.find(m=>m.id==='brisResearch'),adaptiveModel);
 const liveGridIds=compact?['brisResearch','brisContender',...(((preview.drfLoaded??preview.drf)&&preview.drf)?['drfV44c']:[])]:preview!==null?[...(preview.brisnet?currentGridIds.filter(id=>id.startsWith('bris')):[]),...(preview.drf?['drfV44c']:[])]:d.models.some(m=>m.id==='drfV44c')?[...currentGridIds.filter(id=>id!=='drfContender'),'drfV44c']:currentGridIds;
 const visibleModelIds=preview!==null?liveGridIds:d.models.some(m=>m.id==='drfV44c')?liveGridIds:d.drf_blend?[...currentGridIds,'drfBlend']:currentGridIds;
 const showBris=preview!==null?preview.brisnet:d.models.some(m=>m.id==='brisResearch'&&m.available);
 const shownIds=compact?liveGridIds:visibleModelIds.filter(id=>!id.startsWith('bris')||showBris).filter(id=>id!=='drfV44c'&&id!=='drfContender'||d.models.some(m=>m.id===id&&m.available));
 const headers={ca2:'CA-2',brisResearch:'Brisnet-RR',brisAdaptive:'RR Adaptive',brisTapeta:'RR-Tapeta<br>Research',brisTapetaNative:'Tapeta-Native',brisContender:'Brisnet<br>Contender',drfV44c:'DRF V4.4c',drfContender:'DRF Contender<br>Late +50%',drfBlend:'DRF V4.4c<br>Blend'};
 const combined=preview!==null&&showBris?combinedValidationForDashboard(d,preview.brisRace,preview.validationCA2??ca):compact?{decision:'PASS',reason:'Matching Brisnet PP required',order:[]}:null;
 const showBrisColumns=compact||showBris,showCA2=compact||(preview!==null&&showBris);
 const cardModels=liveGridIds.map(id=>d.models.find(m=>m.id===id)??(compact?{id,label:labels[id],available:false,reason:id==='drfV44c'?'Matching DRF PP required':'Matching Brisnet PP required',placeholder:true}:null)).filter(Boolean);
 const order=sharedRaceOrder(d,combined,ca);
 const combinedRanks=new Map((combined?.decision==='VALIDATION_NEEDED'?combined.order??[]:[]).map((n,i)=>[n,i+1]));
 const blendRanks=new Map((d.drf_blend?.rankings??[]).map(h=>[key(h),h.rank]));
 const row=h=>`<tr>${compact?`<td class="shared-order-rank">${order.ranks.get(key(h))??'—'}</td>`:''}<th scope="row">${h.n?'#'+esc(h.n)+' ':''}${esc(h.name)}</th>${showBrisColumns?`<td>${esc(d.prime_power?.[key(h)]||'—')}</td>`:''}${[...(showCA2?['ca2']:[]),...(combined?['combinedValidation']:[]),...shownIds,'morningLine'].map(id=>`<td${compact&&id===order.id?' class="ranking-source-column"':''}>${(id==='ca2'?caRanks.get(key(h)):id==='drfBlend'?blendRanks.get(key(h)):id==='combinedValidation'?combinedRanks.get(program(h)):h.ranks[id])??'—'}</td>`).join('')}${d.has_fts&&!compact?`<td>${ftsCell(h)}</td>`:''}</tr>`;
 const table=rows=>`<div class="dashboard-scroll" tabindex="0" role="region" aria-label="Model ranking comparison"><table class="dashboard-table"><thead><tr>${compact?'<th scope="col" class="shared-order-rank">Rank</th>':''}<th scope="col">Horse</th>${showBrisColumns?'<th scope="col">Prime Power</th>':''}${[...(showCA2?['ca2']:[]),...(combined?['combinedValidation']:[]),...shownIds].map(id=>`<th scope="col"${compact&&id===order.id?' class="ranking-source-column"':''}>${id==='combinedValidation'?'Combined<br>Validation Needed':headers[id]||esc(id)}</th>`).join('')}<th scope="col">M/L<br>rank</th>${d.has_fts&&!compact?'<th scope="col">FTS<br>Research</th>':''}</tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>`;
 return `<div class="dashboard-heading"><div><div class="kicker">Race day dashboard</div><h3 class="sectiontitle">Shared selections &amp; order</h3></div><span class="badge">${d.field.length} eligible runners</span></div>
 ${d.demonstration?'<p class="small muted">Demonstration card · upload current PPs before use.</p>':''}
 <div class="dashboard-readiness">${showCA2?`<div data-model-id="ca2"${order.id==='ca2'?' class="ranking-source"':''}><b>CA-2${!d.models.some(m=>m.id==='ca2')&&!showBris?'<small class="model-angle">Stretch Position &amp; Finishing Ability</small>':''}</b><span>${ca?.decision==='RATEABLE'?ca.order.slice(0,4).map((n,i)=>`${i+1}. #${esc(n)}`).join(' · '):'PASS — '+esc(ca?.reason||'Matching Brisnet PP required')}</span>${caPassHtml}${ca?.fallback_input?.status==='RECOVERED'?'<small>Verified running-position fallback · preview only</small>':''}<small>Validation only · independent history pending</small></div>`:''}${combined?`<div data-model-id="combinedValidation" class="model-combined-summary${order.id==='combinedValidation'?' ranking-source':''}"><b>${esc(VALIDATION_LABEL)}<small class="model-angle">Surface &amp; Distance Model Selection</small></b><span class="combined-model-order">${combined.decision==='VALIDATION_NEEDED'?combined.order.slice(0,4).map((n,i)=>`${i+1}. #${esc(n)}`).join(' · '):'PASS — '+esc(combined.reason)}</span><small>${combined.rule?esc(combined.segment+' · '+({calendar90:'90-day CA-2',calendar45:'45-day CA-2',weighted5:'Weighted CA-2',RR:'Brisnet RR'}[combined.rule.winner])+' winner · '+({PP:'Prime Power','RR within four':'RR within top four','RR full field':'RR full field'}[combined.rule.companions])+' companions'):'Validation only · PASS'}</small></div>`:''}${cardModels.map(m=>`<div data-model-id="${esc(m.id)}"${order.id===m.id?' class="ranking-source"':''}><b>${esc(m.label)}${m.placeholder&&m.id==='drfV44c'?'<small class="model-angle">Recent Beyers &amp; Current Form</small>':''}</b><span>${m.available?`${m.ranked}/${m.eligible} ranked · ${m.complete?'full field':'incomplete field'} · ${esc(m.decision)}`:esc(m.reason)}</span>${m.recovery_status==='RECOVERED'?`<small>RATEABLE — Recovered: ${m.recovery_reasons.map(h=>esc('#'+h.n+' '+h.name+': '+h.reasons.join('; '))).join(' · ')}</small>`:''}${m.unrated?.length?`<details class="tiny muted"><summary>PASS/HOLD: ${m.unrated.length} unranked starter${m.unrated.length===1?'':'s'}</summary><ul>${m.unrated.map(h=>`<li>#${esc(h.n)} ${esc(h.name)}: ${h.reasons.map(esc).join('; ')}</li>`).join('')}</ul></details>`:''}</div>`).join('')}${compact?`<div><b>Prime Power</b><span>${showBris?'Printed Brisnet ratings':'Matching Brisnet PP required'}</span></div><div><b>Morning Line</b><span>${d.morning_line.ranked}/${d.morning_line.eligible} priced · Reference</span></div>`:''}</div>
 ${!compact&&notice?`<p class="small" role="status">${notice.kind==='winner'?'⚠ Alternative winner':'ℹ Exacta companion'}: RR #${esc(notice.original)} → Adaptive #${esc(notice.alternative)} · ${esc(notice.message)}</p>`:''}
 ${!compact&&adaptive?`<p class="tiny muted race-day-explanation" role="status">RR Adaptive · ${esc(adaptive.configuration)} · ${esc(adaptive.reason)}</p>`:''}
 ${visibleModelIds.includes('drfBlend')&&d.drf_blend?.decision==='PASS'?`<p class="tiny muted">DRF Blend PASS · ${esc(d.drf_blend.reason)}</p>`:''}
 ${(d.display_issues??d.issues).length?`<p class="small bad" role="status">${(d.display_issues??d.issues).map(esc).join(' · ')}</p>`:''}
 ${d.starter_audit?.status==='MISMATCH'?`<p class="small bad" role="status">Official starter roster mismatch: missing ${esc(d.starter_audit.missing.join(', ')||'none')}; unexpected ${esc(d.starter_audit.unexpected.join(', ')||'none')}; identity mismatch ${esc(d.starter_audit.identityMismatch.join(', ')||'none')}. Structured freeze validation rejects this supplied-roster mismatch; the separate local Freeze All Models action is not certified.</p>`:d.starter_audit?.status==='MATCHES_SUPPLIED_ROSTER'?'<p class="tiny muted">Active field matches supplied starter roster; source and timing remain independently unverified.</p>':d.starter_audit?.status==='UNVERIFIED_ROSTER'?'<p class="small bad">Supplied starter roster is invalid or lacks an HTTPS source reference.</p>':''}
 <p class="tiny muted race-day-explanation">${order.id?'Horse rows are ordered by '+esc(order.label)+' rank; unranked runners follow in program-number order.':'Horse rows are shown in program-number order.'} Other model rankings remain independent.</p>
 <p class="tiny muted race-day-explanation">Prime Power shows the number and rank printed in the Brisnet PP; printed ranks stay unchanged after scratches. RATEABLE means the field has ranking evidence; model validation and pre-race freeze verification are separate. Other numbers are each system’s rank. “—” means unranked or unavailable. ${d.has_fts?'FTS Research shows pedigree, trainer debut stats and recent workout percentile; it does not change model ranks. ?/* flag small pedigree samples.':''}</p>
 ${compact?`<div class="shared-rank-status" role="status" aria-label="Shared selections ranking source"><b>Ranking order: ${esc(order.label)}${order.id&&order.id!=='combinedValidation'?' (fallback)':''}</b>${order.fallbackReason?`<span>${esc(order.fallbackReason)}</span>`:''}${sharedOrderReuploadHint(preview?.brisRace,combined)?`<span>${esc(sharedOrderReuploadHint(preview.brisRace,combined))}</span>`:''}</div>`:''}
 ${[...d.shortlist,...(d.remaining||[]),...(d.unranked||[])].length?table(order.rows):'<p class="small muted">Load verified PPs to compare selections.</p>'}
 ${compact&&d.has_fts?`<section class="fts-horizontal" aria-label="First-time starter research"><b>First-time starters</b>${order.rows.filter(h=>d.fts_research?.[key(h)]).map(h=>`<p><b>#${esc(h.n)} ${esc(h.name)}</b> · ${esc(ftsResearchLine(d.fts_research[key(h)]))}</p>`).join('')}</section>`:''}
 ${preview!==null&&showBris?combinedWagersHtml(combined,d,ca):''}
 <p class="tiny muted dashboard-footer">Morning line: ${esc(d.morning_line.provider)} · ${d.morning_line.ranked}/${d.morning_line.eligible} priced.</p><div class="dashboard-plan-controls"><button type="button" class="secondary" id="dashboardFreeze">Freeze full card</button><span id="dashboardSnapshotStatus" class="tiny muted" role="status"></span></div>`;
}

