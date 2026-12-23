// Isolated forward research cohort. Never add to the retrospective simulator archive.
// Source ranking accepts only a PP and pre-race confirmation, never chart outcomes.
import {createHash} from 'node:crypto';
import {PREMIUM_CALLS_PARSER_ID} from './brisnet-premium-parser.js';
import {rankCA2Validated} from './ca2-raceday.js';
import {captureCombinedValidation} from './historical-combined-validation.js';
import {buildRaceDashboard} from './race-day-dashboard.js';
import {historicalStarterSelection} from './historical-starter-selection.js';
import {reconcileChartStarters} from './historical-chart-reconcile.js';
import {correctRaceConditions} from './manual-race-conditions.js';
import {verifyPostTimeEvidence} from './pre-race-post-time.js';
import {verifyOfficial} from './historical-results.js';
import {paperEligibility} from './paper-results.js';
import {distanceIdentity} from './historical-archive-evidence.js';
export const SCHEMA='nyra-combo-forward-v1';
export const VERSIONS=Object.freeze({ca2CombinedValidation:'CA2-COMBINED-VALIDATION-v2-shadow',ca2:'CA2-v1.0',brisResearch:'BRISNET-BEST063400-LATE25-EARLY75-20261104'});
const fail=m=>{throw Error(m)};
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const norm=s=>['Synthetic','Synth','Tapeta'].includes(s)?'Synth':s;
const hashOk=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const explicitTime=s=>typeof s==='string'&&/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)&&Number.isFinite(Date.parse(s));
const key=r=>JSON.stringify([r.date,r.track.toLowerCase().trim(),Number(r.number)]);
const registry=/^https:\/\/github\.com\/kirkmarshall5-ux\/nyra-handicapper-in-GitHub\/issues\/[1-9]\d*$/;
function projectModel(model,id,field,race,fts){
 if(!model||model.model_id!==VERSIONS[id])fail('Unexpected locked model version: '+id);
 const eligibility=paperEligibility(model,field,race);
 const reason=fts?'Active first-time starter: research-only PASS':field.length<4?'Fewer than four starters for fixed comparison':eligibility.included?null:model.reason||eligibility.reasons.join('; ');
 return {id,version:model.model_id,decision:reason?'PASS':'RATEABLE',reason,rankings:reason?[]:model.rankings.map(h=>({n:String(h.n),name:h.name,rank:h.rank}))};
}
export function captureForward({card,number,confirmation,pdfjsVersion,existing=[],now=Date.now()}){
 if(pdfjsVersion!=='4.10.38'||card?.parser_version!==PREMIUM_CALLS_PARSER_ID||!hashOk(card?.source_sha256)||!card.sourceName)fail('Pinned PDF.js and hashed operator-captured original PP required');
 if(!Number.isFinite(now))fail('Invalid capture clock');
 const original=card.races?.[number],c=confirmation;
 if(!original||!c||c.track!==card.track||c.date!==card.date||Number(c.race)!==Number(number)||original.track!==card.track||original.date!==card.date||Number(original.race)!==Number(number))fail('Pre-race card identity mismatch');
 if(c.verifiedByUser!==true||!String(c.confirmedBy||'').trim()||!/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/.test(c.rosterSource||'')||!explicitTime(c.observedAt)||Date.parse(c.observedAt)>now)fail('Pre-race roster/conditions confirmation required');
 const post=verifyPostTimeEvidence(c.postTimeEvidence,{now,raceDate:card.date,track:card.track,raceNumber:Number(number)});
 if(!post.verified)fail(post.errors.join('; '));
 if(Date.parse(c.observedAt)>=Date.parse(c.postTimeEvidence.scheduledPost))fail('Roster confirmation at or after scheduled post');
 const surface=norm(c.surface),distance=c.distanceFurlongs;
 if(!['Dirt','Turf','Synth'].includes(surface)||!Number.isFinite(distance)||distance<2||distance>32)fail('Confirmed surface and distance required');
 if(!Array.isArray(c.field)||c.field.length<2||c.field.some(h=>!/^\d+$/.test(String(h.n))||!String(h.name||'').trim()))fail('Complete uncoupled confirmed starter roster required');
 const checked=reconcileChartStarters(original.horses,c.field);
 if(!checked.ok)fail(checked.reason);
 const manual=c.field.filter(h=>{const x=original.horses.find(p=>String(p.n)===String(h.n));return ['AE','ALSO_ELIGIBLE','MTO','MAIN_TRACK_ONLY'].includes(x.original_entry_status||x.entry_status)||String(x.odds).toUpperCase()==='SCR';});
 if(manual.length&&(!Array.isArray(c.manualAdmissions)||manual.some(h=>!c.manualAdmissions.some(p=>String(p)===String(h.n)))))fail('Explicit manual AE/MTO/restore confirmation required');
 let slots=historicalStarterSelection({BRISNET:{...card,races:{[number]:original}}},'BRISNET',number,checked.starters);
 if(original.surface!==surface||original.distance_furlongs!==distance){
  slots=correctRaceConditions(slots,'BRISNET',number,{surface,furlongs:distance},c.observedAt);
  slots=historicalStarterSelection(slots,'BRISNET',number,checked.starters);
 }
 const race=slots.BRISNET.races[number];
 const dashboard=buildRaceDashboard({anchor:race,sources:{BRISNET:{race}},officialStarterRoster:c.field.map(h=>({program:String(h.n),horse:h.name})),officialStarterSource:c.rosterSource});
 if(dashboard.starter_audit?.status!=='MATCHES_SUPPLIED_ROSTER')fail('Dashboard roster differs');
 const field=dashboard.field.map(h=>({n:String(h.n),name:h.name}));
 if(field.length!==checked.starters.length||!reconcileChartStarters(field,c.field).ok)fail('Active field differs from confirmed roster');
 const rd={track:card.track,date:card.date,number:Number(number),surface,distance:distance+'F'};
 const fts=dashboard.has_fts===true||Object.keys(dashboard.fts_research||{}).length>0;
 const combo=captureCombinedValidation(dashboard,race,rankCA2Validated(race,card.date));
 const models=Object.keys(VERSIONS).map(id=>projectModel(id==='ca2CombinedValidation'?combo:dashboard.models.find(m=>m.id===id),id,field,rd,fts));
 const record={schema:SCHEMA,kind:'FORWARD_CANDIDATE_UNANCHORED',capturedAt:new Date(now).toISOString(),race:rd,field,fts,models,source:{provider:'BRISNET',name:card.sourceName,sha256:card.source_sha256,parserVersion:card.parser_version,pdfjsVersion},confirmation:{confirmedBy:c.confirmedBy,observedAt:c.observedAt,rosterSource:c.rosterSource,scheduledPost:c.postTimeEvidence.scheduledPost,postSource:c.postTimeEvidence.sourceUrl,postObservedAt:c.postTimeEvidence.observedAt,manualAdmissions:manual.map(h=>String(h.n))}};
 if(existing.some(x=>key(x.record?.race??x.race)===key(rd)))fail('Race already registered; no replacement or duplicate');
 return {record,digestSha256:sha(record)};
}
export function validateSeal(seal){
 const r=seal?.record;
 if(r?.schema!==SCHEMA||r.kind!=='FORWARD_CANDIDATE_UNANCHORED'||!hashOk(seal.digestSha256)||sha(r)!==seal.digestSha256)fail('Invalid forward record or digest');
 if(!hashOk(r.source?.sha256)||r.source.provider!=='BRISNET'||r.source.parserVersion!==PREMIUM_CALLS_PARSER_ID||r.source.pdfjsVersion!=='4.10.38')fail('Unverified source evidence');
 if(!explicitTime(r.capturedAt)||!explicitTime(r.confirmation?.scheduledPost)||Date.parse(r.capturedAt)>=Date.parse(r.confirmation.scheduledPost)||!explicitTime(r.confirmation.observedAt)||Date.parse(r.confirmation.observedAt)>Date.parse(r.capturedAt)||!explicitTime(r.confirmation.postObservedAt)||Date.parse(r.confirmation.postObservedAt)>Date.parse(r.capturedAt))fail('Invalid pre-race timestamps');
 if(!Array.isArray(r.field)||r.field.length<2||new Set(r.field.map(h=>String(h.n))).size!==r.field.length||new Set(r.field.map(h=>String(h.name).toLowerCase())).size!==r.field.length||r.field.some(h=>!/^\d+$/.test(h.n)||!h.name))fail('Invalid frozen field');
 if(r.models?.length!==3||new Set(r.models.map(m=>m.id)).size!==3)fail('Three locked model records required');
 for(const m of r.models){
  if(VERSIONS[m.id]!==m.version||!['PASS','RATEABLE'].includes(m.decision)||!Array.isArray(m.rankings))fail('Invalid locked model decision');
  if(m.decision==='PASS'){if(m.rankings.length||!m.reason)fail('PASS must have no ranks and an explanation');}
  else if(r.fts||m.reason||r.field.length<4||m.rankings.length!==r.field.length||m.rankings.some((h,i)=>h.rank!==i+1)||new Set(m.rankings.map(h=>h.n)).size!==r.field.length||!m.rankings.every(h=>r.field.some(f=>f.n===h.n&&f.name===h.name)))fail('Incomplete frozen ranking');
 }
 return r;
}
// Receipt must be retrieved directly from the GitHub API by the caller, not user-supplied JSON.
// The checker establishes consistency, not authenticity of an arbitrary object.
export function evaluateReceipt(seal,issue,{now=Date.now()}={}){
 const r=validateSeal(seal);
 if(!registry.test(issue?.html_url||'')||issue.pull_request||!String(issue.body||'').split(/\s+/).includes(seal.digestSha256))fail('Exact digest in designated GitHub issue required');
 const created=Date.parse(issue.created_at),updated=Date.parse(issue.updated_at);
 const stop=Date.parse(r.confirmation.scheduledPost);
 if(![created,updated,now].every(Number.isFinite)||created<Date.parse(r.capturedAt)||updated<created||updated>now||created>=stop||updated>=stop)fail('Receipt not consistently before scheduled post');
 return {status:'RECEIPT_CONSISTENT_IF_API_VERIFIED',createdAt:issue.created_at,updatedAt:issue.updated_at,url:issue.html_url};
}
export function evaluateForwardCandidate(seal,issue,official,{now=Date.now()}={}){
 const r=validateSeal(seal),receipt=evaluateReceipt(seal,issue,{now});
 if(official?.cancelled||official?.refund||official?.coupled||official?.chartIssue||official?.nonstandard)fail('Nonstandard or disputed official race');
 const off=official?.actualPostTime;
 // Chart time often has only minute precision: require receipt strictly before the reported minute.
 if(!off?.verified||off.sourceRef!==official.sourceRef||!explicitTime(off.utc)||Date.parse(off.utc)>now||Date.parse(receipt.updatedAt)>=Date.parse(off.utc))fail('Verified actual chart off-time required after receipt');
 if(norm(official.surface)!==r.race.surface||distanceIdentity(official.distance)!==distanceIdentity(r.race.distance))fail('Late surface/distance change; retain original prediction, no settlement');
 const finish=verifyOfficial(r,{...official,surface:r.race.surface,distance:r.race.distance},{win:true,exacta:true});
 const results=r.models.map(m=>{
  if(m.decision==='PASS')return {model:m.id,decision:'PASS',reason:m.reason,stakeCents:0,returnedCents:0};
  const [winner,second]=finish,a=m.rankings[0].n,win=a===winner,exacta=win&&m.rankings.slice(1,4).some(h=>h.n===second);
  const returnedCents=(win?Math.round(official.win2*100):0)+(exacta?Math.round(official.exactaPay*200/official.exactaBase):0);
  return {model:m.id,decision:'SETTLED',stakeCents:800,returnedCents,win,exacta};
 });
 return {status:'CANDIDATE_ONLY_REQUIRE_TRUSTED_API_AND_CHART',raceKey:key(r.race),receipt,common:results.every(m=>m.decision==='SETTLED'),results};
}
