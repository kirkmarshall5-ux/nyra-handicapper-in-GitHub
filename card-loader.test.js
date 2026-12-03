import test from 'node:test';
import assert from 'node:assert/strict';
import {reconstructPage, parseCard, replaceCardAtomically, runnerStateKey, primaryRaceDistance} from './card-loader.js';
const items=(rows)=>rows.flatMap(([y,parts])=>parts.map(([x,str])=>({str,transform:[1,0,0,1,x,y]})));
const page=(n,rows)=>reconstructPage(items(rows),n);
const header=(race,y=700)=>[[y,[[10,`Race ${race}`],[90,'Maiden $50,000'],[240,'6F Dirt'],[330,'Post Time']]]];
const drfHeader=(race,documentPage,y=750)=>[[y,[[10,'Bel,'],[55,`race ${race},`],[125,`page:${documentPage}`]]]];
const copyrightedDrfHeader=(race,documentPage,y=750)=>[[y,[[10,'Bel,'],[55,`race ${race},`],[125,`page:${documentPage}`],[180,'Copyright© Daily Racing Form LLC and Equibase Company LLC. All rights reserved.']]]];
const runner=(n,name,y)=>[[y,[[10,String(n)],[35,name],[180,'Own: Stable']]]];
const multilineRunner=(n,odds,name,y)=>[[y,[[10,String(n)]]],[y-12,[[10,odds]]],[y-24,[[45,name]]],[y-36,[[45,'Own: Stable']]]];
test('coordinate reconstruction preserves items, coordinates, and reading order',()=>{const p=page(1,[[100,[[80,'World'],[10,'Hello']]],[120,[[10,'Top']]]]);assert.deepEqual(p.lines.map(x=>x.text),['Top','Hello World']);assert.equal(p.items[0].transform[4],80)});
test('race spans pages, continuation runners survive, same-page next race splits, historical Race 4 ignored, and 1A works',()=>{const pages=[page(1,[...header(1),...runner('1','Alpha',650)]),page(2,[...runner('1A','Beta',700),[600,[[10,'Race 4 at Saratoga last year']]],...header(2,500),...runner('2','Gamma',450)])];const c=parseCard(pages);assert.deepEqual(Object.keys(c.races),['1','2']);assert.deepEqual(c.races[1].horses.map(h=>h.n),['1','1A']);assert.equal(c.races[2].horses[0].name,'Gamma')});
test('real DRF Bel page headers are authoritative and repeated headers continue the same race',()=>{const pages=[page(1,[...drfHeader(1,1),...runner('1','Alpha',700)]),page(2,[...drfHeader(1,2),...runner('1A','Beta',700),[600,[[10,'Race 9 historical running line']]]]),page(3,[...drfHeader(2,3),...runner('2','Gamma',700)])];const c=parseCard(pages);assert.equal(c.track,'Belmont Park');assert.deepEqual(Object.keys(c.races),['1','2']);assert.deepEqual(c.races[1].horses.map(h=>h.n),['1','1A']);assert.deepEqual(c.races[2].horses.map(h=>h.name),['Gamma'])});
test('embedded DRF footer still assigns its physical page',()=>{const rows=[...runner('5','Middle Page Horse',700),[20,[[10,'TRAINER: Dirt(100 .20 $1.50) Bel, race 5, page:13 Copyright© Daily Racing Form LLC']]]];const c=parseCard([page(13,rows)]);assert.deepEqual(c.races[5].horses.map(h=>[h.n,h.name]),[['5','Middle Page Horse']])});
test('DRF footers assign each entire physical page before runner discovery',()=>{const footer=(race,n)=>copyrightedDrfHeader(race,n,20);const pages=[page(1,[...multilineRunner('1','9-5','Mystrix',700),[300,[[10,'Race 8 Maiden $50,000 6F Dirt historical result']]],...footer(1,1)]),page(2,[...multilineRunner('1A','8-1','Coupled Entry',700),[250,[[10,'Race 10 Stakes $100,000 1M Turf historical result']]],...footer(1,2)]),page(3,[...multilineRunner('2','12-1','Lithos',700),[280,[[10,'Race 1 Maiden $50,000 6F Dirt historical result']]],...footer(2,3)])];const c=parseCard(pages);assert.deepEqual(Object.keys(c.races),['1','2']);assert.deepEqual(c.races[1].horses.map(h=>[h.n,h.name]),[['1','Mystrix'],['1A','Coupled Entry']]);assert.deepEqual(c.races[2].horses.map(h=>[h.n,h.name]),[['2','Lithos']])});
test('copyright-suffixed DRF headers and multi-line runners preserve repeated races and 1A',()=>{const pages=[page(1,[...copyrightedDrfHeader(1,1),...multilineRunner('1','5-1','Alpha',700)]),page(2,[...copyrightedDrfHeader(1,2),...multilineRunner('1A','8/1','Beta (L)',700),[600,[[10,'Race 7 historical running line']]]]),page(3,[...copyrightedDrfHeader(2,3),...multilineRunner('2','3-1','Gamma',700)])];const c=parseCard(pages);assert.deepEqual(Object.keys(c.races),['1','2']);assert.deepEqual(c.races[1].horses.map(h=>[h.n,h.name]),[['1','Alpha'],['1A','Beta']]);assert.deepEqual(c.races[2].horses.map(h=>h.name),['Gamma'])});
test('actual Belmont item sequence finds multiple runners on one page despite intervening reconstructed rows',()=>{const rows=[...copyrightedDrfHeader(1,1),[700,[[10,'1']]],[690,[[10,'9-5']]],[680,[[45,'Mystrix']]],[670,[[250,'unrelated column text']]],[660,[[250,'more column text']]],[650,[[45,'Own: Reeves Thoroughbred Racing']]], [600,[[10,'2']]],[590,[[10,'12-1']]],[580,[[45,'Lithos']]],[570,[[45,'Own: Legion Racing']]],[520,[[10,'1A'],[145,'8-1']]],[500,[[45,"Runner's Choice"]]],[480,[[45,'Own: Coupled Stable']]]];const c=parseCard([page(1,rows)]);assert.deepEqual(c.races[1].horses.map(h=>[h.n,h.name]),[['1','Mystrix'],['2','Lithos'],['1A',"Runner's Choice"]])});
test('geometric runner blocks allow odds after Own and reject historical and statistical decoys',()=>{const rows=[...copyrightedDrfHeader(1,1),[720,[[420,'88'],[470,'Beyer']]], [700,[[20,'1']]],[680,[[55,'Mystrix']]],[660,[[55,'Own: Reeves Thoroughbred Racing']]],[650,[[70,'Late'],[120,'Early']]],[640,[[20,'9-5']]],[625,[[400,'2'],[440,'Mdn2ndStart']]], [600,[[20,'2']]],[580,[[55,'Lithos']]],[560,[[55,'Own: Legion Racing']]],[550,[[75,'Bred by Example Farm']]],[540,[[20,'12-1']]],[500,[[20,'1A']]],[480,[[55,"Devil's Advocate-Jr."]]],[460,[[55,'Own: Coupled Stable']]],[440,[[20,'8-1']]],[300,[[400,'4'],[445,'TurfSprints']]],[280,[[400,'7'],[445,'historical race date']]]];const c=parseCard([page(1,rows)]);assert.deepEqual(c.races[1].horses.map(h=>[h.n,h.name]),[['1','Mystrix'],['2','Lithos'],['1A',"Devil's Advocate-Jr."]])});
test('complete same-row name wins over a shorter PDF fragment and distance token is not a program',()=>{const rows=[...copyrightedDrfHeader(2,3),[700,[[20,'2']]],[680,[[55,"Curlin's"],[88,'Magic']]],[660,[[55,'Own: Stable']]],[620,[[20,'6F']]],[600,[[55,'Historical Noise']]],[580,[[55,'Own: Old Stable']]]];const c=parseCard([page(3,rows)]);assert.deepEqual(c.races[2].horses.map(h=>[h.n,h.name]),[['2',"Curlin's Magic"]])});
test('split multi-word DRF horse name is reconstructed without treating Early as pace noise',()=>{const rows=[...copyrightedDrfHeader(5,9),[700,[[20,'6']]],[680,[[55,'Early'],[82,'Returns']]],[660,[[55,'Own: Country Life Farm']]],[640,[[20,'15-1']]]];const c=parseCard([page(9,rows)]);assert.deepEqual(c.races[5].horses.map(h=>[h.n,h.name]),[['6','Early Returns']])});
test('Own supplied as independent PDF items bounds a runner header',()=>{const c=parseCard([page(1,[...header(1),[650,[[10,'3'],[30,'Separate Pieces'],[170,'Own:'],[210,'Example']]]])]);assert.equal(c.races[1].horses[0].name,'Separate Pieces')});
test('incomplete identity is deterministic and collision-safe',()=>{const a=parseCard([page(1,[...header(1),...runner(1,'Alpha',650)])],{sourceName:'a.pdf'}),b=parseCard([page(1,[...header(1),...runner(2,'Beta',650)])],{sourceName:'a.pdf'});assert.match(a.id,/unknown/);assert.notEqual(a.id,b.id);assert.equal(a.id,parseCard([page(1,[...header(1),...runner(1,'Alpha',650)])],{sourceName:'a.pdf'}).id)});
test('runner state includes card, race, number, normalized name',()=>{assert.notEqual(runnerStateKey('a',1,{n:'1',name:'Horse'}),runnerStateKey('b',1,{n:'1',name:'Horse'}));assert.match(runnerStateKey('a',2,{n:'1A',name:'Horse Name'}),/a\|r2\|1A\|horse-name/)});
test('malformed input fails atomically',()=>{const old={id:'old'};const r=replaceCardAtomically(old,[page(1,[[100,[[10,'not a card']]]])]);assert.equal(r.replaced,false);assert.equal(r.card,old)});
test('bundled sample remains exactly 11 races and 107 runners',async()=>{const html=await (await import('node:fs/promises')).readFile('index.html','utf8');const json=html.match(/const SAMPLE_RACES=(.*?);\r?\n/s)[1];const races=JSON.parse(json);assert.equal(Object.keys(races).length,11);assert.equal(Object.values(races).reduce((n,r)=>n+r.horses.length,0),107)});

test('Oct 4 DRF wider stacked runner header is accepted while remaining Own-bounded',()=>{const rows=[...copyrightedDrfHeader(1,1),[700,[[20,'1']]],[688,[[20,'15-1']]],[670,[[72,'Bahia Blue']]],[642,[[58,'Own: Three Diamonds Farm']]],[600,[[20,'2']]],[588,[[20,'6-1']]],[570,[[72,'Rufus the Red']]],[542,[[58,'Own: Example Stable']]]];const card=parseCard([page(1,rows)]);assert.deepEqual(card.races[1].horses.map(h=>[h.n,h.name]),[['1','Bahia Blue'],['2','Rufus the Red']])});

test('Oct 4 DRF may place horse name slightly above program number',()=>{const rows=[...copyrightedDrfHeader(1,1),[700,[[49,'Bahia Blue']]],[694,[[36,'1']]],[686,[[34,'15-1']]],[654,[[49,'Own: Drazin Dennis A']]]];const card=parseCard([page(1,rows)]);assert.deepEqual(card.races[1].horses.map(h=>[h.n,h.name]),[['1','Bahia Blue']])});
test('DRF numeric month/day/year date is normalized',()=>{const rows=[[770,[[10,'Daily Racing Form Belmont Park (10/4/2026)']]],...copyrightedDrfHeader(1,1),...runner('1','Bahia Blue',700)];const card=parseCard([page(1,rows)]);assert.equal(card.date,'2026-10-04');assert.match(card.id,/2026-10-04/)});

test('Oct 4 DRF combined program and horse-name PDF item is parsed',()=>{const rows=[...copyrightedDrfHeader(1,1),[700,[[36,'1 Bahia Blue']]],[688,[[35,'15-1']]],[676,[[49,'Own: Drazin Dennis A']]]];const card=parseCard([page(1,rows)]);assert.deepEqual(card.races[1].horses.map(h=>[h.n,h.name]),[['1','Bahia Blue']])});
test('Oct 4 DRF program can touch horse name in a combined PDF item',()=>{const rows=[...copyrightedDrfHeader(3,5),[700,[[36,'6I Need a Miracle']]],[688,[[35,'8-1']]],[676,[[49,'Own: Example Stable']]]];const card=parseCard([page(5,rows)]);assert.deepEqual(card.races[3].horses.map(h=>[h.n,h.name]),[['6','I Need a Miracle']])});

test('one DRF Own header cannot create two runners',()=>{const rows=[...copyrightedDrfHeader(1,1),[700,[[36,'1 Bahia Blue']]],[694,[[38,'11 Belmont Park']]],[688,[[35,'15-1']]],[676,[[49,'Own: Sure Thing Stables LLC']]]];const card=parseCard([page(1,rows)]);assert.equal(card.races[1].horses.length,1);assert.equal(card.races[1].horses[0].name,'Bahia Blue')});

test('unmatched Own header recovers one runner without loosening geometry',()=>{const rows=[...copyrightedDrfHeader(1,1),[700,[[36,'7']]],[690,[[35,'3-1']]],[620,[[52,'Jackpot Jackie']]],[540,[[49,'Own: Jackpot Farm']]]];const card=parseCard([page(1,rows)]);assert.deepEqual(card.races[1].horses.map(h=>[h.n,h.name]),[['7','Jackpot Jackie']])});

test('Oct 4 structural DRF headings split races on the same physical page and reject pace/index decoys',()=>{const rows=[[760,[[10,'INDEX TO ENTRIES']]],[750,[[10,'Bahia Blue , 1']]],[740,[[10,'1 Belmont Park Moc75000C']]],[730,[[10,'6 Furlongs MAIDEN OPTIONAL CLAIMING. Purse $80,000']]],[720,[[10,'Post time: 12:35 ET']]],[700,[[10,'1']]],[690,[[10,'15-1']]],[680,[[45,'Bahia Blue']]],[670,[[45,'Own: Drazin Dennis A']]],[650,[[45,'TimeformUS Pace: Early 65 Late 38']]],[640,[[10,'88']]],[630,[[45,'Late 47']]],[620,[[10,'2 Belmont Park Clm 20000B']]],[610,[[10,'6 Furlongs CLAIMING. Purse $40,000']]],[600,[[10,'Post time: 1:05 ET']]],[580,[[10,'1']]],[570,[[10,'6-1']]],[560,[[45,'Cloudy Chance']]],[550,[[45,'Own: Pantofel Stable LLC']]]];const card=parseCard([page(1,rows)]);assert.deepEqual(Object.keys(card.races),['1','2']);assert.deepEqual(card.races[1].horses.map(h=>[h.n,h.name,h.ml]),[['1','Bahia Blue','15-1']]);assert.deepEqual(card.races[2].horses.map(h=>[h.n,h.name,h.ml]),[['1','Cloudy Chance','6-1']]);});


test('structural DRF recovers runner when PDF.js merges header rows',()=>{const rows=[[760,[[10,'1 Belmont Park Moc75000C']]],[750,[[10,'6 Furlongs MAIDEN OPTIONAL CLAIMING. Purse $80,000']]],[740,[[10,'Post time: 12:35 ET']]],[700,[[10,'9']]],[690,[[10,'30-1']]],[680,[[45,'Bet Bold']]],[670,[[45,'Own: Nova Stables']]],[650,[[10,'10 10-1 First to Engage']]],[640,[[45,'Own: Sure Thing Stables LLC']]],[620,[[45,'TimeformUS Pace: Early 65 Late 47']]]];const card=parseCard([page(1,rows)]);assert.deepEqual(card.races[1].horses.map(h=>[h.n,h.name,h.ml]),[['9','Bet Bold','30-1'],['10','First to Engage','10-1']]);});

test('structural DRF recovers post-owner odds sharing a row with pedigree column text',()=>{const rows=[[760,[[10,'1 Belmont Park Moc75000C']]],[750,[[10,'6 Furlongs MAIDEN OPTIONAL CLAIMING. Purse $80,000']]],[740,[[10,'Post time: 12:35 ET']]],[700,[[10,'9']]],[690,[[10,'30-1']]],[680,[[55,'Bet Bold']]],[670,[[55,'Own: Nova Stables']]],[650,[[35,'10']]],[640,[[55,'First to Engage'],[193,'B. c. 2 (May) EASMAY26 $65,000']]],[630,[[55,'Own: Sure Thing Stables LLC'],[193,'Sire: Engage (Into Mischief) $2,500']]],[620,[[37,'10-1'],[193,'Dam: Regal Madame (Colonel John)']]],[600,[[55,'TimeformUS Pace: Early 65 Late 65']]]];const card=parseCard([page(1,rows)]);assert.deepEqual(card.races[1].horses.map(h=>[h.n,h.name,h.ml]),[['9','Bet Bold','30-1'],['10','First to Engage','10-1']]);});


test('simulation Stage 1: DRF primary distances normalize fractional typography',()=>{
 assert.equal(primaryRaceDistance(['1Â MILES (Turf). MAIDEN SPECIAL WEIGHT.']), '1 1/16M');
 assert.equal(primaryRaceDistance(['6ô Furlongs MAIDEN SPECIAL WEIGHT']), '6 1/2F');
 assert.equal(primaryRaceDistance(['6 Furlongs MAIDEN SPECIAL WEIGHT']), '6F');
 assert.equal(primaryRaceDistance(['(If off turf, run 1 Mile on Tapeta)']), '');
});
test('simulation Stage 1: structural DRF parser passes distance to race setup',()=>{
 const rows=[[760,[[10,'1 Belmont Park Md Sp Wt100k']]],[750,[[10,'1Â MILES (Turf). MAIDEN SPECIAL WEIGHT.']]], [740,[[10,'Post time: 1:10 ET']]],[700,[[10,'1']]],[690,[[10,'3-1']]],[680,[[45,'On Time Delivery']]],[670,[[45,'Own: Gainesway Stable']]]];
 const card=parseCard([page(1,rows)]);
 assert.equal(card.races[1].dist,'1 1/16M');
});


test('Fair Grounds and Remington Park DRF race headings parse without altering runner scoring',()=>{
 for(const [track,code] of [['Fair Grounds','fg'],['Remington Park','rp']]){
  const p=page(1,[[750,[[10,`1 ${track} Md Sp Wt50k`]]],...multilineRunner('1','5-1','Alpha',700),...multilineRunner('2','8-1','Beta',590)]);
  const card=parseCard([p]);
  assert.deepEqual(Object.keys(card.races),['1']);
  assert.deepEqual(card.races[1].horses.map(h=>h.name),['Alpha','Beta']);
 }
});
test('FG, RP and GP abbreviated DRF page headers resolve track identity',()=>{
 for(const [code,track] of [['Fg','Fair Grounds'],['Rp','Remington Park'],['Gp','Gulfstream Park']]){
  const p=page(1,[[750,[[10,`${code}, race 1, page:1`]]],...runner('1','Alpha',700),...runner('2','Beta',600)]);
  const card=parseCard([p]);
  assert.equal(card.track,track);
  assert.equal(card.races[1].horses.length,2);
 }
});

test('strict FG/RP headings retain track identity and strip heading prefix',()=>{
 for(const [track,name] of [['Fair Grounds','Fair Grounds'],['Remington Park','Remington Park']]){
  const p=page(1,[[750,[[10,'1 '+track+' 12/20/2025 Maiden 6 Furlongs Dirt']]],...multilineRunner('1','4-1','Test Runner',700)]);
  const card=parseCard([p]);
  assert.equal(card.track,name);
  assert.equal(card.races[1].track,name);
  assert.ok(!card.races[1].cls.startsWith('1 '+track));
 }
});
test('strict DRF pace evidence is bounded by owner anchors and never imputed',()=>{
 const p=page(1,[
  [750,[[10,'1 Fair Grounds 12/20/2025 Maiden 6 Furlongs Dirt']]],
  ...multilineRunner('1','4-1','Alpha Horse',700),
  [652,[[45,'TimeformUS Pace: Early 102 Late 78']]],
  ...multilineRunner('2','8-1','Beta Horse',600),
  [552,[[45,'No TimeformUS pace supplied']]]
 ]);
 const card=parseCard([p]);
 assert.deepEqual(card.races[1].horses[0].ppEvidence,{timeformEarly:102,timeformLate:78,source:'DRF TimeformUS Pace',status:'extracted'});
 assert.equal(card.races[1].horses[1].ppEvidence,undefined);
});

test('lowercase DRF coupled program normalizes across repeated pages without merging runners',()=>{const pages=[page(1,[...copyrightedDrfHeader(1,1),...multilineRunner('1','5-1','Alpha',700)]),page(2,[...copyrightedDrfHeader(1,2),...multilineRunner('1a','8/1','Beta (L)',700)]),page(3,[...copyrightedDrfHeader(2,3),...multilineRunner('2','3-1','Gamma',700)])];const c=parseCard(pages);assert.deepEqual(c.races[1].horses.map(h=>[h.n,h.name]),[['1','Alpha'],['1A','Beta']]);assert.deepEqual(c.races[2].horses.map(h=>h.n),['2']);});
