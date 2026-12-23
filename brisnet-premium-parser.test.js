import test from 'node:test';import assert from 'node:assert/strict';
import {parsePPCard,detectPPFormat} from './pp-format-router.js';
const i=(str,x,y,width=str.length*3.16)=>({str,transform:[1,0,0,1,x,y],width});
function fixture(){return [{pageNumber:1,items:[i("Premium Plus PP's",10,760),i('Belmont',120,760),i('1 Mile. October 16, 2026 Race 1',200,760),i('brisnet.com Bloodstock Research',10,20),i('Example Runner (E/P 5)',45,650),i('1',17,645),i('Life: 3 1 - 0 - 0',390,650),i('8/1',17,636),i('DATE TRK',10,600),i('E1',218,600),i('E2/',229.57,600),i('LP',243.89,600),i('1c',256.83,600),i('2c',267.56,600),i('SPD PP ST',279.66,600),i('09Sep26Del',10,590),i('6f ft',60,590),i('103 105/',214.52,590,22.48),i('79',243.68,590,6.32),i('+17 +18',253.56,590,20.44),i('73',281.81,590,8.19),i('10',291.68,590,6.32)]}];}
test('Premium Plus keeps merged pace, shape and post columns distinct',()=>{const f=fixture();assert.equal(detectPPFormat(f),'BRISNET_PREMIUM_PLUS');const h=parsePPCard(f).races[1].horses[0],l=h.ratings.lines[0];assert.deepEqual([l.e1,l.e2,l.late,l.shape1,l.shape2,l.speed],[103,105,79,17,18,73]);assert.deepEqual(h.beyer_figures,[]);assert.equal(h.timeform_early,null);assert.equal(l.race_rating,null);assert.equal(l.furlongs,6);});
test('missing LP remains Unknown without shifting other columns',()=>{const f=fixture();f[0].items=f[0].items.filter(x=>x.str!=='79');const l=parsePPCard(f).races[1].horses[0].ratings.lines[0];assert.equal(l.late,null);assert.equal(l.speed,73);assert.equal(l.shape1,17);});
test('blank source cells are classified without inventing ratings or losing verified columns',()=>{const f=fixture();f[0].items=f[0].items.filter(x=>x.str!=='79');const c=parsePPCard(f),l=c.races[1].horses[0].ratings.lines[0];assert.equal(l.status,'PARTIAL_RATINGS_SOURCE_VERIFIED');assert.equal(l.source.cells.late.status,'SOURCE_BLANK');assert.equal(l.late,null);assert.equal(l.speed,73);assert.deepEqual(l.rating_gaps,[{field:'late',reason:'SOURCE_BLANK',source_text:''}]);assert.ok(!c.validation_issues.some(s=>/missing pace/.test(s)));});
test('workout rows remain in their horse block, including printed prior-year dates',()=>{const f=fixture();f[0].items.push(i("×10Oct Bel tr.t 4f ft :48¨ B 1/20 28Oct'25 Fai 4f ft :50¨ B 6/6",20,570));const h=parsePPCard(f).races[1].horses[0];assert.equal(h.source_context.workouts.length,2);assert.equal(h.source_context.workouts[0].seconds,48.2);assert.equal(h.source_context.workouts[1].date,'2025-10-28');assert.equal(h.source_context.workout_scoring_enabled,false);assert.equal(h.source_context.workout_text,'');assert.deepEqual(h.beyer_figures,[]);});
test('workouts never leak into the adjacent horse block',()=>{const f=fixture(),other=fixture()[0].items.filter(x=>x.transform[5]<=650).map(x=>({...x,transform:x.transform.map((v,j)=>j===5?v-220:v),str:x.str==='Example Runner (E/P 5)'?'Other Runner (P 3)':x.str==='1'?'2':x.str}));f[0].items.push(...other,i('10Oct Bel 4f ft :48 B 2/10',20,570),i('09Oct Sar 3f ft :37 B 3/12',20,350));const hs=parsePPCard(f).races[1].horses;assert.equal(hs.length,2);assert.deepEqual(hs.map(h=>h.source_context.workouts.map(w=>w.date)),[['2026-10-10'],['2026-10-09']]);});
test('five-furlong source omission of E1 leaves E2 and LP in their original columns',()=>{const f=fixture();f[0].items=f[0].items.filter(x=>x.str!=='103 105/');f[0].items.find(x=>x.str==='6f ft').str='5f ft';f[0].items.push(i('105/',229.57,590,7.43));const l=parsePPCard(f).races[1].horses[0].ratings.lines[0];assert.equal(l.e1,null);assert.equal(l.e2,105);assert.equal(l.late,79);assert.equal(l.speed,73);assert.equal(l.source.cells.e1.status,'SOURCE_BLANK');});
test('three-digit LP and Speed retain their own columns',()=>{const f=fixture();f[0].items=f[0].items.filter(x=>!['103 105/','79','73'].includes(x.str));f[0].items.push(i('93/ 113',229.11,590,20.89),i('88',217.68,590,6.32),i('106',277.71,590,12.29));const l=parsePPCard(f).races[1].horses[0].ratings.lines[0];assert.deepEqual([l.e1,l.e2,l.late,l.speed],[88,93,113,106]);});
test('FTS never invents pace or run style',()=>{const f=fixture();f[0].items=f[0].items.filter(x=>x.transform[5]!==590);f[0].items.find(x=>x.str.startsWith('Life:')).str='Life: 0 0 - 0 - 0';const h=parsePPCard(f).races[1].horses[0];assert.equal(h.ratings.run_style,'NA');assert.deepEqual(h.ratings.lines,[]);});
test('unsafe roster, future lines and mixed editions reject',()=>{let f=fixture();f[0].items=f[0].items.filter(x=>x.str!=='1');assert.throws(()=>parsePPCard(f),/program number/);f=fixture();f[0].items.find(x=>x.str==='09Sep26Del').str='17Oct26Del';assert.throws(()=>parsePPCard(f),/not before/);f=fixture();f[0].items.push(i("Ultimate PP's",10,10));assert.throws(()=>parsePPCard(f),/Mixed/);});
test('date-column merged conditions recover history while all numeric columns stay fixed',()=>{const f=fixture();f[0].items=f[0].items.filter(x=>x.str!=='6f ft');f[0].items.find(x=>x.str==='09Sep26Del').str='09Sep26Del à 1ˆ fm';const l=parsePPCard(f).races[1].horses[0].ratings.lines[0];assert.equal(l.surface,'Turf');assert.equal(l.furlongs,8.5);assert.deepEqual([l.e1,l.e2,l.late,l.shape1,l.shape2,l.speed],[103,105,79,17,18,73]);assert.equal(l.condition_evidence.status,'SOURCE_TOKEN_VERIFIED');});
test('unsupported historical conditions remain unknown and generate review notes',()=>{const f=fixture();f[0].items.find(x=>x.str==='6f ft').str='1Z ft';const c=parsePPCard(f);assert.equal(c.races[1].horses[0].ratings.lines[0].furlongs,null);assert.ok(c.validation_issues.some(s=>/historical conditions unresolved/.test(s)));});

const scratchAppendix=(extra=[])=>({pageNumber:49,items:[i("Premium Plus PP's",10,760),i('Belmont',120,760),i('SCRATCH WATCH',10,740),i('Horses scratched within the past 45 days since their last race.',10,720),i('HORSE DATE / RACE CLASS REASON',10,700),i('Example Runner 09Oct26 - 1BEL Trainer',10,680),...extra]});
test('standalone historical Scratch Watch appendix is excluded without changing current scratches',()=>{
 const before=parsePPCard(fixture()),after=parsePPCard([...fixture(),scratchAppendix()]);
 assert.deepEqual(after.races,before.races);
});
test('unrecognized pages and Scratch Watch pages with runner evidence still reject',()=>{
 for(const appendix of [scratchAppendix([i('Life: 3 1 - 0 - 0',390,650)]),scratchAppendix([i('Lost Runner (P 3)',45,650)]),{pageNumber:49,items:[i('SCRATCH WATCH',10,740)]}]){
  assert.throws(()=>parsePPCard([...fixture(),appendix]),/race heading missing on page 49/);
 }
 const wrongTrack=scratchAppendix();wrongTrack.items[1].str='Keeneland';
 assert.throws(()=>parsePPCard([...fixture(),wrongTrack]),/race heading missing/);
});

test('retains printed Prime Power decimal and rank without deriving a new rank',()=>{
 const f=fixture();f[0].items.push(i('Prime Power: 110.0 (3rd)',280,650));
 const h=parsePPCard(f).races[1].horses[0];
 assert.equal(h.ratings.prime_power,110);
 assert.equal(h.ratings.prime_power_rank,'3rd');
 assert.equal(h.ratings.prime_power_display,'110.0 (3rd)');
 const blank=parsePPCard(fixture()).races[1].horses[0];
 assert.equal(blank.ratings.prime_power_display,null);
});

test('short-race heading retains starts without treating Wind/Winner/Horse as pace',()=>{
 const f=fixture();f[0].items=f[0].items.filter(x=>x.transform[5]!==600||x.str==='DATE TRK'||x.str==='SPD PP ST');
 f[0].items.push(i('Wind Winner Horse RACETYPE',60,600));
 f[0].items.find(x=>x.str==='6f ft').str='1000 ft';
 const h=parsePPCard(f).races[1].horses[0],l=h.ratings.lines[0];
 assert.equal(h.life_starts,3);assert.equal(l.date,'2026-09-09');
 assert.deepEqual([l.e1,l.e2,l.late,l.speed],[null,null,null,null]);
 assert.equal(l.source.cells.speed.status,'UNSUPPORTED_SHORT_RACE_LAYOUT');
 assert.match(l.source.heading_text,/Wind Winner Horse/);
});
test('unrecognized heading still rejects instead of guessing columns',()=>{
 const f=fixture();f[0].items.find(x=>x.str==='E1').str='Unknown';
 assert.throws(()=>parsePPCard(f),/column heading unverified/);
});

test('Woodbine imported main course is synthetic while turf remains turf',()=>{
 const f=fixture();f[0].items.find(x=>x.str==='Belmont').str='Woodbine';
 const r=parsePPCard(f).races[1];assert.equal(r.surface,'Synth');assert.equal(r.conditions.surface,'Synth');
 f[0].items.find(x=>x.str==='1 Mile. October 16, 2026 Race 1').str='1 Mile (T). October 16, 2026 Race 1';
 assert.equal(parsePPCard(f).races[1].surface,'Turf');
});

test('operator-backed source cells feed CA-2 without unused margins and preserve old parser identity',async()=>{
 const {parse,parseLegacyLocked}=await import('./ca2-profile.mjs');
 const {PREMIUM_CALLS_PARSER_ID}=await import('./brisnet-premium-parser.js');
 const {ca2InputVersion,CA2_CALLS_ID,CA2_LOCKED_ID}=await import('./ca2-raceday.js');
 const f=fixture();
 f[0].items.push(i('1C',317,600),i('2C',332.96,600),i('Str',347.55,600),i('Fin',362.12,600),i('JOCKEY',378,600));
 const cells=[[0,'7',321],[2,'2',350],[3,'1',366],[4,'12',608]];
 f[0].printedIntegers=cells.map(([column,str,end],operator)=>({column,str,end,x:end-str.length*3.16,y:590,operator}));
 const a=parsePPCard(f),r=a.races[1],l=r.horses[0].ratings.lines[0];
 assert.equal(a.parser_version,PREMIUM_CALLS_PARSER_ID);assert.equal(ca2InputVersion(r),CA2_CALLS_ID);
 assert.deepEqual(parse(l),[[7,null,2,1],12]);
 assert.deepEqual(parse(JSON.parse(JSON.stringify(l))),parse(l));
 assert.deepEqual(parse({...l,shape1:null,shape2:null,past_post:null}),[[7,null,2,1],12]);
 assert.equal(parse({...l,e1:999}),null);
 assert.equal(parse({...l,source:{...l.source,y:591}}),null);
 const bad=structuredClone(l);bad.source.ca2_calls.proof.field.str='13';assert.equal(parse(bad),null);
 const unresolved=structuredClone(l);unresolved.source.ca2_calls={status:'OPERATOR_CALLS_UNRESOLVED'};assert.equal(parse(unresolved),null);
 const old=parsePPCard(f.map(({printedIntegers,...page})=>page));assert.equal(ca2InputVersion(old.races[1]),CA2_LOCKED_ID);assert.equal(parseLegacyLocked(old.races[1].horses[0].ratings.lines[0]),null);
});
test('printed No-contest rows are retained separately, not official starts or pace evidence',()=>{
 const f=fixture();f[0].items.find(x=>x.str.startsWith('Life:')).str='Life: 0 0 - 0 - 0';
 f[0].items.push(i('No-contest 7',510,590));
 const card=parsePPCard(f),h=card.races[1].horses[0];
 assert.equal(h.life_starts,0);assert.equal(h.ratings.run_style,'NA');assert.deepEqual(h.ratings.lines,[]);
 assert.equal(h.source_context.non_start_lines.length,1);
 assert.equal(h.source_context.non_start_lines[0].date,'2026-09-09');
 assert.match(h.source_context.non_start_lines[0].source.text,/No-contest 7$/);
 assert.match(card.validation_issues[0],/no-contest event/);
 f[0].items.find(x=>x.str.startsWith('Life:')).str='Life: 3 1 - 0 - 0';
 const experienced=parsePPCard(f).races[1].horses[0];
 assert.equal(experienced.life_starts,3);assert.deepEqual(experienced.ratings.lines,[]);
 assert.equal(experienced.source_context.non_start_lines.length,1);
});
test('ordinary running lines with zero official starts still fail closed with runner details',()=>{
 const f=fixture();f[0].items.find(x=>x.str.startsWith('Life:')).str='Life: 0 0 - 0 - 0';
 assert.throws(()=>parsePPCard(f),/FTS\/running-line contradiction: race 1, page 1, #1 Example Runner/);
});
