// Offline research only. No production caller or archive admission is added.
// Individual horse order is immutable. Ticket rank basis is explicitly opt-in.
import {paperEligibility} from './paper-results.js';
import {verifyOfficial} from './historical-results.js';
import {trackKey} from './historical-track-identity.js';
import {mergePendingCharts} from './historical-pending-charts.js';
export const INTEREST_RESEARCH_VERSION='coupled-interest-settlement-research-v1';
export const INTEREST_RANK_BASIS='DISTINCT_WAGERING_INTEREST_RANK';
const COUPLED_BLOCKER='Coupled or unverified program numbers require entry-level settlement';
const n=h=>typeof h?.n==='string'?h.n:typeof h?.program==='string'?h.program:'';
const name=h=>String(h?.name??h?.horse??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const own=(o,k)=>Object.hasOwn(o??{},k);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const program=s=>typeof s==='string'&&/^[1-9]\d*[A-Z]?$/.test(s);
const interest=s=>typeof s==='string'&&/^[1-9]\d*$/.test(s);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const fail=reason=>{throw Error(reason);};
const hold=reason=>({schema:INTEREST_RESEARCH_VERSION,status:'WITHHELD',researchOnly:true,reason,stake:0,returned:0,wagers:[]});
const cents=v=>{
 if(typeof v!=='number'||!Number.isFinite(v)||v<0||!Number.isSafeInteger(Math.round(v*100))||Math.abs(v*100-Math.round(v*100))>1e-7)fail('Invalid or non-cent monetary amount');
 return Math.round(v*100);
};
const positive=v=>{const c=cents(v);if(c<=0)fail('Positive verified payout/denomination required');return c;};
const scaled=(stake,payout,base)=>{
 const a=BigInt(stake)*BigInt(payout),b=BigInt(base);
 const x=(2n*a+b)/(2n*b);if(x>BigInt(Number.MAX_SAFE_INTEGER))fail('Scaled payout exceeds safe cents');return Number(x);
};
function roster(field){
 if(!Array.isArray(field)||field.length<2||field.some(h=>!program(n(h))||!name(h))||
    new Set(field.map(n)).size!==field.length||new Set(field.map(name)).size!==field.length)fail('Complete unique individual starter programs and names required');
 return field.map(h=>[n(h),name(h)]).sort((a,b)=>a[0].localeCompare(b[0]));
}
function exactObjectKeys(o,keys){
 return o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
}
function assertResultIdentity(r,o){
 if(!r?.race||!o||!nonempty(r.race.track)||!/^\d{4}-\d{2}-\d{2}$/.test(r.race.date??'')||!Number.isInteger(Number(r.race.number))||Number(r.race.number)<1||
   o.track!==r.race.track||o.date!==r.race.date||Number(o.race)!==Number(r.race.number)||
   !['Dirt','Turf','Synth'].includes(r.race.surface)||o.surface!==r.race.surface||!nonempty(r.race.distance)||String(o.distance)!==String(r.race.distance))fail('Race identity or actual conditions mismatch');
 const field=roster(r.field);if(!eq(field,roster(o.field)))fail('Official starter roster differs from locked rankings');
 const finish=o.finish;if(!Array.isArray(finish)||finish.length!==field.length||finish.some(x=>!program(x))||new Set(finish).size!==field.length||!field.every(([p])=>finish.includes(p)))fail('Complete individual official finishing order required');
}
function assertOrdinaryPaidOrder(o){
 if(o.chartIssue||o.cancelled||o.refund||o.nonstandard||o.nonstandardKind!==undefined||o.finishTies!==undefined||o.officialPositions!==undefined||o.exactaPayouts!==undefined||o.disqualifications?.length||o.nonfinishers?.length)fail('Special paid-order policy requires separate adjudication');
}
function assertProof(p,kinds){
 if(!p||!kinds.includes(p.kind)||!nonempty(p.sourceRef)||!hash(p.sha256)||!nonempty(p.locator))fail('Explicit official source reference, fingerprint and evidence locator required');
}
// Narrow positive chart case: exactly one numbered/suffixed pair occupies
// physical second and third, the chart prints identical positive place/show
// amounts for both, and the published trifecta uses the next distinct interest.
// This is corroborating mapping evidence only; never settle trifecta here.
// Other chart layouts or scratched partners need reviewed final-tote evidence.
function verifyExplicitChartMapping(o){
 const f=o.finish,map=o.interestMap,raw=o.chartMappingProof;
 const suffix=f.filter(p=>/[A-Z]$/.test(p));
 if(suffix.length!==1||!f.includes(map[suffix[0]])||f.length<4||
    !f.slice(1,3).includes(suffix[0])||!f.slice(1,3).includes(map[suffix[0]])||f[0]!==map[f[0]])fail('Chart-only mapping requires a single complete pair placed second and third');
 const rows=raw?.rawWpsRows;
 if(!Array.isArray(rows)||rows.length!==3||new Set(rows.map(n)).size!==3||!f.slice(0,3).every(p=>rows.some(h=>n(h)===p&&name(h)===name(o.field.find(x=>n(x)===p)))))fail('Explicit chart WPS rows must match first three individual horses');
 const winner=rows.find(h=>n(h)===f[0]),a=rows.find(h=>n(h)===f[1]),b=rows.find(h=>n(h)===f[2]);
 if(positive(winner.win2)!==positive(o.win2)||positive(winner.place2)!==positive(o.place2[map[f[0]]])||a.win2!==null||b.win2!==null||
    positive(a.place2)!==positive(b.place2)||positive(a.show2)!==positive(b.show2)||positive(a.place2)!==positive(o.place2[map[f[1]]]))fail('Chart WPS rows do not corroborate a single paid place interest');
 const distinct=[...new Set(f.map(p=>map[p]))];
 if(!eq(raw?.rawTrifecta,distinct.slice(0,3))||distinct.length<3)fail('Published chart trifecta must corroborate distinct-interest paid order');
 if(raw.rawSuperfecta!==undefined&&(!eq(raw.rawSuperfecta,distinct.slice(0,4))||distinct.length<4))fail('Published chart superfecta conflicts with distinct-interest paid order');
}
// Structural gate only: a locally reviewed map must be supplied by a reviewer
// reading the cited official source. A digest/flag by itself is not proof.
export function validateCoupledEvidence(r,o,pendingChart){
 assertResultIdentity(r,o);assertOrdinaryPaidOrder(o);
 if(o.schema!=='nyra-coupled-paid-result-review-v1'||o.reviewState!=='REVIEWED_RESEARCH_ONLY'||o.paidOrderKind!=='STANDARD_DISTINCT_TOP_TWO_INTERESTS'||o.verified!==false)fail('Coupled settlement requires a separate reviewed research record, never a verified archive record');
 assertProof(o.chartProof,['OFFICIAL_RESULT_CHART']);
 // Bind the newly reviewed chart to Stage 1's immutable pending source.
 if(!pendingChart||pendingChart.sha256!==o.chartProof.sha256||pendingChart.file!==o.chartProof.sourceRef)fail('Matching retained pending chart fingerprint required');
 const [validated]=mergePendingCharts([],[pendingChart]);
 const matches=validated.parsed.pending.filter(p=>Number(p.race)===Number(o.race)&&p.date===o.date&&trackKey(p.track)===trackKey(o.track));
 if(matches.length!==1||!matches[0].coupledStarterEvidence||!eq(roster(matches[0].coupledStarterEvidence.starterField),roster(o.field))||validated.parsed.races.some(p=>Number(p.race)===Number(o.race)&&p.verified===true))fail('Retained coupled starter evidence does not match reviewed roster');
 assertProof(o.interestProof,['OFFICIAL_FINAL_TOTE','OFFICIAL_CHART_EXPLICIT_INTERESTS']);
 if(o.interestProof.kind==='OFFICIAL_CHART_EXPLICIT_INTERESTS'&&(o.interestProof.sha256!==o.chartProof.sha256||o.interestProof.sourceRef!==o.chartProof.sourceRef))fail('Explicit chart mapping must reference the same reviewed chart');
 if(o.interestProof.kind==='OFFICIAL_FINAL_TOTE'&&o.interestProof.sha256===o.chartProof.sha256)fail('Independent final-tote proof must reference its own source bytes');
 const f=r.field.map(n);
 if(!f.some(p=>/[A-Z]$/.test(p))||!exactObjectKeys(o.interestMap,f))fail('Explicit paid wagering-interest mapping for every actual starter required');
 for(const p of f)if(!interest(o.interestMap[p])||o.interestMap[p]!==p.replace(/[A-Z]$/,''))fail('Unsupported or conflicting official wagering-interest identifier');
 const paid=o.finish.slice(0,2).map(p=>o.interestMap[p]);
 if(paid[0]===paid[1])fail('Top two horses share an interest; paid-order interpretation requires separate adjudication');
 if(!eq(o.paidOrder,paid)||!eq(o.exactaPair,paid))fail('Explicit paid order and exacta combination must match distinct finishing interests');
 if(!exactObjectKeys(o.place2,paid)||paid.some(p=>cents(o.place2[p])<=0))fail('Complete two-interest place payout map required');
 positive(o.win2);positive(o.exactaPay);positive(o.exactaBase);
 if(o.interestProof.kind==='OFFICIAL_CHART_EXPLICIT_INTERESTS')verifyExplicitChartMapping(o);
 return {map:o.interestMap,winner:paid[0],second:paid[1],win2:o.win2,place2:o.place2,exactaPay:o.exactaPay,exactaBase:o.exactaBase};
}
function validateOrdinaryEvidence(r,o,strategy){
 assertResultIdentity(r,o);assertOrdinaryPaidOrder(o);
 verifyOfficial(r,o,strategy);
 return {map:Object.fromEntries(r.field.map(h=>[n(h),n(h)])),winner:o.finish[0],second:o.finish[1],win2:o.win2,place2:o.place2,exactaPay:o.exactaPay,exactaBase:o.exactaBase};
}
function configCents(config){
 if(!config||typeof config!=='object')fail('Wager configuration required');
 const win=cents(config.win??0),place=cents(config.place??0),exacta=cents(config.exacta??0),tickets=config.tickets??[];
 if(!Array.isArray(tickets)||(!win&&!place&&(!exacta||!tickets.length)))fail('No active wagers');
 if(exacta&&tickets.some(p=>!Array.isArray(p)||p.length!==2||p.some(k=>!Number.isInteger(k)||k<1)))fail('Invalid rank ticket');
 return {win,place,exacta,tickets};
}
function activeFTS(r){return !!r.fts_research&&r.field.some(h=>own(r.fts_research,name(h)));}
function interestRanks(rankings,map){
 const seen=new Set(),rows=[];
 rankings.forEach((h,i)=>{const p=n(h),v=map[p];if(!interest(v))fail('Ranked horse missing official wagering-interest identity');if(!seen.has(v)){seen.add(v);rows.push({interest:v,representativeProgram:p,horseRank:i+1,interestRank:rows.length+1});}});
 return rows;
}
// Returns a separate research schema, never a normal historical result.
// On a coupled field the caller MUST explicitly opt in to distinct-interest
// ranks. Rank 2 is the next distinct betting interest, not necessarily horse 2.
export function simulateInterestWagers(r,o,model,config,{rankBasis,pendingChart}={}){
 try{
  const c=configCents(config),field=r?.field;roster(field);
  if(r.cancelled)return hold('Race cancelled');
  if(activeFTS(r))return hold('First-time starter race: research only');
  const coupled=field.some(h=>/[A-Z]$/.test(n(h)));
  if(coupled&&rankBasis!==INTEREST_RANK_BASIS)return hold('Explicit distinct wagering-interest rank basis required');
  let paid;
  if(coupled)paid=validateCoupledEvidence(r,o,pendingChart);
  const eligibility=paperEligibility(model,field,r.race);
  const blockers=eligibility.reasons.filter(reason=>!coupled||reason!==COUPLED_BLOCKER);
  if(blockers.length)return hold(blockers.join('; '));
  // A special blend with partial rankings is not allowed for coupled research.
  if(coupled&&(!Array.isArray(model.rankings)||!eq(roster(model.rankings),roster(field))||model.rankings.some((h,i)=>h.rank!==i+1)))return hold('Complete sequential locked individual rankings required for coupled research');
  if(!coupled)paid=validateOrdinaryEvidence(r,o,{win:c.win,place:c.place,exacta:c.exacta&&c.tickets.length?c.exacta:0});
  const projection=interestRanks(model.rankings,paid.map),first=projection[0]?.interest,pairs=new Map();
  if(!first)fail('Ranked wagering interest unavailable');
  if(c.exacta)for(const pair of c.tickets){
   const [a,b]=pair.map(k=>projection[k-1]?.interest);
   if(!a||!b||a===b)return hold('Requested exacta interest rank unavailable or identical; no partial stake counted');
   pairs.set(JSON.stringify([a,b]),[a,b]);
  }
  const wagers=[];
  const add=(type,stake,hit,payout,base,selection)=>wagers.push({type,cost:stake/100,hit,returned:hit?scaled(stake,positive(payout),base)/100:0,selection});
  if(c.win){positive(paid.win2);add('win',c.win,first===paid.winner,paid.win2,200,[first]);}
  if(c.place){for(const v of [paid.winner,paid.second])positive(paid.place2?.[v]);add('place',c.place,[paid.winner,paid.second].includes(first),paid.place2?.[first],200,[first]);}
  if(pairs.size){const base=positive(paid.exactaBase);positive(paid.exactaPay);for(const [a,b] of pairs.values())add('exacta',c.exacta,a===paid.winner&&b===paid.second,paid.exactaPay,base,[a,b]);}
  const stake=wagers.reduce((a,w)=>a+cents(w.cost),0),returned=wagers.reduce((a,w)=>a+cents(w.returned),0);
  if(!Number.isSafeInteger(stake)||!Number.isSafeInteger(returned)||!stake)fail('Unsafe or empty ticket totals');
  return {schema:INTEREST_RESEARCH_VERSION,status:'SIMULATED_RESEARCH_ONLY',researchOnly:true,rankBasis:coupled?INTEREST_RANK_BASIS:'ORIGINAL_HORSE_RANK',stake:stake/100,returned:returned/100,net:(returned-stake)/100,roi:100*(returned/stake-1),firstChoiceWinner:n(model.rankings[0])===o.finish[0],winningInterestSelected:first===paid.winner,exactaHit:wagers.some(w=>w.type==='exacta'&&w.hit),horseOrder:model.rankings.map(n),interestProjection:projection,winningHorse:o.finish[0],winningInterest:paid.winner,paidExacta:[paid.winner,paid.second],wagers,theoreticalScaling:true};
 }catch(e){return hold(e.message);}
}
