import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseEquibaseResults,matchEquibaseResults,chartDistance} from './equibase-results-parser.js';
import {evaluateHistoricalCard} from './historical-results.js';
const snapshot=JSON.parse(readFileSync(new URL('./fixtures/historical-results-synthetic.json',import.meta.url)));
function chart({base=2,pay=30,pair='1-2',extra='',track='Synthetic Test Track',date='August 31, 2024',coupled=false,place=true}={}){
 let y=780;const items=[];
 const row=cells=>{for(const [x,str,width=String(str).length*4]of cells)items.push({str:String(str),transform:[1,0,0,1,x,y],width});y-=12;};
 row([[10,track+' - '+date+' - Race 1']]);row([[10,'Distance: Six Furlongs On The Dirt']]);
 row([[10,'Last Raced'],[74,'Pgm Horse Name (Jockey)'],[249,'Wgt M/E'],[468,'Odds'],[494,'Comments']]);
 for(const [n,name,odds]of [['1','Demo Alpha','3.00'],['2','Demo Beta','2.00'],['3','Demo Gamma','4.00']])row([[80,n==='1'&&coupled?'1A':n],[96,name+' (Smith, John)'],[249,'123'],[475,odds],[494,'ran']]);
 row([[10,'Fractional Times: 22.00']]);row([[10,'Total WPS Pool: 10000']]);
 row([[8,'Pgm Horse'],[134,'Win',15],[162,'Place',21],[195,'Show',21],[228,'Wager Type'],[308,'Winning Numbers'],[411,'Payoff',24],[469,'Pool']]);
 row([[15,'1'],[30,'Demo Alpha'],[135,'8.00'],...(place?[[169,'4.00']]:[]),[203,'2.10'],[228,'$'+base.toFixed(2)+' Exacta'],[308,pair],[418,pay.toFixed(2),17],[465,'10,000']]);
 row([[15,'2'],[30,'Demo Beta'],[169,'3.00'],[203,'2.10']]);row([[15,'3'],[30,'Demo Gamma'],[203,'2.20']]);
 if(extra)row([[10,extra]]);
 row([[10,'Copyright 2024 Equibase Company LLC. All Rights Reserved.']]);
 return [{pageNumber:1,items}];
}
test('automatic chart settlement fills identities, full order, place and $2 exacta payouts',()=>{
 const parsed=parseEquibaseResults(chart(),{sourceRef:'test.pdf'});assert.deepEqual(parsed.pending,[]);
 const matched=matchEquibaseResults(snapshot,parsed,'WIN_PLACE_EXACTA');assert.deepEqual(matched.pending,[]);
 const o=matched.officials[1];assert.deepEqual(o.finish,['1','2','3']);assert.deepEqual(o.place2,{'1':4,'2':3});assert.equal(o.verification,'AUTOMATIC_EQUIBASE_CHART');
 const result=evaluateHistoricalCard(snapshot,matched.officials,'WIN_EXACTA');const pp=result.summary.find(m=>m.id==='primePower');assert.equal(pp.returned,23);assert.equal(pp.stake,4);assert.equal(pp.winning,2);assert.equal(pp.bets,3);
});
test('$1 and $2 exacta charts yield identical normalized $1 winning tickets',()=>{
 const settle=options=>evaluateHistoricalCard(snapshot,matchEquibaseResults(snapshot,parseEquibaseResults(chart(options)),'WIN_EXACTA').officials,'WIN_EXACTA').summary;
 assert.deepEqual(settle({base:1,pay:15}),settle({base:2,pay:30}));
});
test('conflicting exacta, coupled entries and dead heats remain pending',()=>{
 for(const option of [{pair:'2-1'},{coupled:true},{extra:'Dead Heat: 1 and 2'}]){
  const p=parseEquibaseResults(chart(option));assert.equal(p.races.length,0);assert.equal(p.pending.length,1);
 }
});
test('wrong track/date cannot replace existing results and fields/conditions must match',()=>{
 for(const option of [{track:'Another Track'},{date:'September 1, 2024'}])assert.throws(()=>matchEquibaseResults(snapshot,parseEquibaseResults(chart(option)),'WIN_EXACTA'),/track\/date differs/);
 const changed=structuredClone(snapshot);changed.races[0].field[0].name='Other horse';
 assert.match(matchEquibaseResults(changed,parseEquibaseResults(chart()),'WIN_EXACTA').pending[0].reason,/starters differ/);
 changed.races[0].race.distance='7F';assert.match(matchEquibaseResults(changed,parseEquibaseResults(chart()),'WIN_EXACTA').pending[0].reason,/distance differs/);
});
test('bad denomination and duplicate charts are rejected; unreadable PDFs do not settle',()=>{
 const pages=chart();pages[0].items.find(i=>i.str==='3.00').str='1.00';assert.match(parseEquibaseResults(pages).pending[0].reason,/denomination/);
 assert.throws(()=>parseEquibaseResults([{items:[]}]),/No readable/);
 // Nonadjacent repeated identities are ambiguous rather than double-counted.
 const a=chart(),b=chart({date:'September 1, 2024'});assert.throws(()=>parseEquibaseResults([...a,...b,...a]),/Duplicate race/);
});
test('distance decoding handles chart words and frozen compact distances',()=>{
 for(const [s,n]of [['One And Three Sixteenth Miles',9.5],['One And Five Sixteenth Miles',10.5],['One And Three Eighth Miles',11],['Six And One Half Furlongs',6.5],['6 1/2F',6.5],['1M',8],['8.5F',8.5],['1½M',12],['One And One Fourth Miles',10]])assert.equal(chartDistance(s),n,s);
});
test('pending parser reason contributes no wagers or returns',()=>{
 const report=evaluateHistoricalCard(snapshot,{'1':{chartIssue:'Unreadable exacta payout',verified:false}},'WIN_EXACTA');assert.equal(report.rows.length,0);assert.equal(report.pending[0].reason,'Unreadable exacta payout');
});
test('an explicit disqualification reorders the official field before payout reconciliation',()=>{
 const pages=chart({pair:'2-3',extra:'Disqualification(s): #1 Demo Alpha from 1 to 3'});
 // Change only the payout-table identities/amount and the promoted winner odds.
 const items=pages[0].items,head=items.findIndex(i=>i.str==='Pgm Horse');
 for(const i of items.slice(head)){
  if(i.transform[4]===15&&i.str==='1')i.str='2';else if(i.transform[4]===15&&i.str==='2')i.str='3';else if(i.transform[4]===15&&i.str==='3')i.str='1';
  if(i.transform[4]===30)i.str=({'Demo Alpha':'Demo Beta','Demo Beta':'Demo Gamma','Demo Gamma':'Demo Alpha'})[i.str]||i.str;
  if(i.transform[4]===135)i.str='6.00';
 }
 const parsed=parseEquibaseResults(pages);assert.deepEqual(parsed.pending,[]);assert.deepEqual(parsed.races[0].finish,['2','3','1']);
});

test('automatic chart intake permits missing unused payouts but selected strategy still requires them',()=>{const noPlace=parseEquibaseResults(chart({place:false}));assert.deepEqual(noPlace.pending,[]);assert.deepEqual(matchEquibaseResults(snapshot,noPlace,'WIN_EXACTA').pending,[]);const saved=matchEquibaseResults(snapshot,noPlace,'WIN_PLACE');assert.deepEqual(saved.pending,[]);assert.equal(evaluateHistoricalCard(snapshot,saved.officials,'WIN_PLACE').pending.length,1);assert.deepEqual(evaluateHistoricalCard(snapshot,saved.officials,'WIN_EXACTA').pending,[]);const pages=chart();pages[0].items=pages[0].items.filter(i=>!['$2.00 Exacta','1-2','30.00'].includes(i.str));const noExacta=parseEquibaseResults(pages);assert.deepEqual(noExacta.pending,[]);assert.deepEqual(matchEquibaseResults(snapshot,noExacta,'WIN_PLACE').pending,[]);const saved2=matchEquibaseResults(snapshot,noExacta,'WIN_EXACTA');assert.deepEqual(saved2.pending,[]);assert.equal(evaluateHistoricalCard(snapshot,saved2.officials,'WIN_EXACTA').pending.length,1);assert.deepEqual(evaluateHistoricalCard(snapshot,saved2.officials,'WIN_PLACE').pending,[]);});

test('chart importer retains explicit, ambiguous and missing off times without affecting payouts',()=>{
 for(const [extra,verified,utc] of [['Off at: 5:57 PM Start: Good',true,'2024-08-31T21:57:00.000Z'],['Off at: 5:57 Start: Good',false,undefined],['',false,undefined]]){
  const p=parseEquibaseResults(chart({track:'Turfway Park',extra}),{sourceRef:'timing.pdf'});
  assert.deepEqual(p.pending,[]);
  const o=p.races[0];assert.equal(o.actualPostTime.verified,verified);assert.equal(o.actualPostTime.utc,utc);
  assert.equal(o.actualPostTime.sourceRef,'timing.pdf');assert.equal(o.win2,8);assert.equal(o.exactaPay,30);
  if(extra&&!verified)assert.equal(o.actualPostTime.raw,'5:57');
 }
});

test('matched schedule enriches ambiguous chart without changing settlement',()=>{
 const snap=structuredClone(snapshot);snap.track='Turfway Park';snap.races[0].race.track=snap.track;
 const parsed=parseEquibaseResults(chart({track:snap.track,extra:'Off at: 5:57 Start: Good'}),{sourceRef:'chart.pdf'});
 const schedule={track:snap.track,race:1,date:snap.date,zone:'America/New_York',raw:'5:55 PM',sourceRef:'schedule.pdf',matchedRace:true};
 const plain=matchEquibaseResults(snap,parsed,'WIN_EXACTA');
 const enriched=matchEquibaseResults(snap,parsed,'WIN_EXACTA',{1:schedule});
 assert.deepEqual(enriched.pending,[]);
 const t=enriched.officials[1].actualPostTime;
 assert.equal(t.inferred,true);assert.equal(t.verified,false);assert.equal(t.utc,'2024-08-31T21:57:00.000Z');assert.equal(t.raw,'5:57');assert.equal(t.scheduleSourceRef,'schedule.pdf');
 assert.deepEqual(evaluateHistoricalCard(snap,plain.officials,'WIN_EXACTA').summary,evaluateHistoricalCard(snap,enriched.officials,'WIN_EXACTA').summary);
 assert.equal(parsed.races[0].actualPostTime.inferred,undefined);
 for(const bad of [{track:'Other'},{race:2},{date:'2024-09-01'},{zone:'America/Los_Angeles'},{matchedRace:false},{raw:'5:55'}]){
 const o=matchEquibaseResults(snap,parsed,'WIN_EXACTA',{1:{...schedule,...bad}}).officials[1];
 assert.equal(o.actualPostTime.inferred,undefined);
 }
});

test('win-only three-starter chart preserves FTS research without inventing payouts',()=>{const pages=chart();pages[0].items=pages[0].items.filter(i=>![169,203,228,308,418,465].includes(i.transform[4])||['Wager Type','Winning Numbers'].includes(i.str));const parsed=parseEquibaseResults(pages);assert.deepEqual(parsed.pending,[]);const o=parsed.races[0];assert.equal(o.win2,8);assert.deepEqual(o.place2,{'1':null,'2':null});assert.equal(o.exactaPay,null);const fts=structuredClone(snapshot);fts.races[0].fts_research={demoalpha:{birth_month:'MAR'}};const matched=matchEquibaseResults(fts,parsed,'WIN_PLACE_EXACTA');assert.deepEqual(matched.pending,[]);const result=evaluateHistoricalCard(fts,matched.officials,'WIN_PLACE_EXACTA');assert.deepEqual(result.pending,[]);assert.ok(result.rows.length&&result.rows.every(r=>!r.included&&r.stake===0&&r.returned===0));assert.equal(evaluateHistoricalCard(snapshot,matched.officials,'WIN_PLACE_EXACTA').pending.length,1);});


test('compound chart and frozen PP yard distances are exact and never rounded to a mile',()=>{
 for(const [s,y] of [
  ['One Mile And Seventy Yards On The Dirt',70],
  ['One Mile And Seventy Yards On The All Weather Track',70],
  ['One Mile And Forty Yards',40],
  ['1M 70Y',70],['1m70yds',70],['1 Mile 40 Yards',40],
  ['One Mile And One Hundred And Ten Yards',110],
  ['One Mile And Seventy-Five Yards',75]
 ])assert.equal(chartDistance(s),8+y/220,s);
 for(const s of ['One Mile And Unknown Yards','One Mile And Seventy','1M 0Y','1M 220Y','1M 999Y','0M 70Y','5M 70Y','1M 70Y extra','One Mile other text','About One Mile And Seventy Yards'])
  assert.equal(chartDistance(s),null,s);
 assert.equal(chartDistance('One Mile On The Dirt'),8);
 assert.equal(chartDistance('One And Three Sixteenth Miles On The All Weather Track'),9.5);
});

test('positioned chart intake distinguishes exact mile-yard distance from an old rounded snapshot',()=>{
 const pages=chart();
 pages[0].items.find(i=>i.str.startsWith('Distance:')).str='Distance: One Mile And Seventy Yards On The Dirt';
 const parsed=parseEquibaseResults(pages);
 assert.deepEqual(parsed.pending,[]);
 assert.equal(parsed.races[0].distanceFurlongs,8+70/220);
 const candidate=structuredClone(snapshot);
 candidate.races[0].race.distance='1M 70Y';
 const matched=matchEquibaseResults(candidate,parsed,'WIN_EXACTA');
 assert.deepEqual(matched.pending,[]);
 assert.equal(matched.officials[1].distance,'1M 70Y');
 assert.equal(matched.officials[1].win2,8);
 assert.equal(matched.officials[1].exactaPay,30);
 const old=structuredClone(candidate);old.races[0].race.distance='1M';
 const wrong=matchEquibaseResults(old,parsed,'WIN_EXACTA');
 assert.deepEqual(wrong.officials,{});assert.match(wrong.pending[0].reason,/distance differs/);
 pages[0].items.find(i=>i.str.startsWith('Distance:')).str='Distance: One Mile And Unknown Yards On The Dirt';
 const invalid=parseEquibaseResults(pages);assert.equal(invalid.races.length,0);assert.match(invalid.pending[0].reason,/could not be read exactly/);
});

test('nested jockey nickname is accepted while canonical horse identity and payouts remain unchanged',()=>{
 const pages=chart();
 pages[0].items.find(i=>i.str==='Demo Alpha (Smith, John)').str='Demo Alpha (Smith, John (Jack))';
 const parsed=parseEquibaseResults(pages);
 assert.deepEqual(parsed.pending,[]);
 assert.deepEqual(parsed.races[0].field.map(x=>x.name),['Demo Alpha','Demo Beta','Demo Gamma']);
 assert.equal(parsed.races[0].win2,8);assert.equal(parsed.races[0].exactaPay,30);
 assert.deepEqual(matchEquibaseResults(snapshot,parsed,'WIN_EXACTA').pending,[]);
 for(const malformed of ['Demo Alpha (Smith, John (Jack)','Demo Alpha (Smith, John ((Jack)))','Demo Alpha (Smith, John (Jack, Jim))','Demo Alpha (Smith, John (Jack)) trailing','Demo Alpha (Smith, John ())']){
  pages[0].items.find(i=>i.str.startsWith('Demo Alpha (')).str=malformed;
  const rejected=parseEquibaseResults(pages);assert.equal(rejected.races.length,0);assert.match(rejected.pending[0].reason,/horse\/jockey/);
 }
});
test('exact downhill turf at Santa Anita is accepted, approximate and unknown layouts remain held',()=>{
 const p=chart({track:'Santa Anita Park'});const d=p[0].items.find(i=>i.str.startsWith('Distance:'));
 d.str='Distance: One And One Fourth Miles On The Downhill turf';
 const accepted=parseEquibaseResults(p);assert.deepEqual(accepted.pending,[]);assert.equal(accepted.races[0].surface,'Turf');assert.equal(accepted.races[0].distanceFurlongs,10);
 for(const desc of ['About Six And One Half Furlongs On The Downhill turf','One And One Fourth Miles On The Mystery turf','One And One Fourth Miles On The Downhill turf unknown']){
  d.str='Distance: '+desc; const rejected=parseEquibaseResults(p);assert.equal(rejected.races.length,0);assert.match(rejected.pending[0].reason,/distance\/surface/);
 }
 const other=chart();other[0].items.find(i=>i.str.startsWith('Distance:')).str='Distance: One And One Fourth Miles On The Downhill turf';
 assert.equal(parseEquibaseResults(other).races.length,0);
});


test('coupled chart retains complete individual starter list as review-only evidence, never as a verified result',()=>{
 const parsed=parseEquibaseResults(chart({coupled:true}),{sourceRef:'held.pdf'});
 assert.equal(parsed.races.length,0);
 const held=parsed.pending[0];
 assert.match(held.reason,/official wagering-interest/);
 assert.deepEqual(held.coupledStarterEvidence,{schema:'nyra-coupled-starter-hold-v1',status:'REVIEW_ONLY',starterField:[{n:'1A',name:'Demo Alpha'},{n:'2',name:'Demo Beta'},{n:'3',name:'Demo Gamma'}],sourcePages:[1]});
 assert.equal(Object.hasOwn(held,'verified'),false);assert.equal(Object.hasOwn(held,'finish'),false);
 const matched=matchEquibaseResults(snapshot,parsed,'WIN_EXACTA');
 assert.deepEqual(matched.officials,{});
 assert.deepEqual(matched.pending[0].coupledStarterEvidence,held.coupledStarterEvidence);
 assert.notEqual(matched.pending[0].coupledStarterEvidence,held.coupledStarterEvidence);
});
