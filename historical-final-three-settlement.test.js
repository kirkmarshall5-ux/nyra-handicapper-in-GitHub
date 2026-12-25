import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEquibaseResults,matchEquibaseResults} from './equibase-results-parser.js';
import {evaluateHistoricalRace,verifyOfficial} from './historical-results.js';
import {settleCustomWagers} from './historical-wager-simulator.js';
import {settleEvidence,exportEvidence,restoreEvidence} from './historical-archive-evidence.js';
import {settlePaperResult} from './paper-results.js';

// Manually transcribed result facts from Equibase screenshots supplied 2026-12-25.
// Positions below describe chart listing order, before applying the AQU DQ.
// These are positioned-text regression fixtures, not actual PDF extraction or
// frozen PP rankings. They must never be imported as retrospective evidence.
const cases=[
 {track:'Kentucky Downs',date:'2026-09-07',heading:'September 7, 2026',race:4,distance:'1M',distanceWords:'One Mile On The Turf',
  source:'IMG_0467.webp',runners:[[1,'Epic Horsepower'],[12,'Democracy Defender'],[2,'Moviestar Handsome'],[11,"Clark’s Corner"],[10,'Maginnesontap'],[3,'Blazy'],[14,'Grand Premiere'],[9,'Whatayasay'],[13,'Melody Man'],[6,'Authoritative'],[4,'Page Two'],[7,'Buckley Gold Water']],
  tie:{place:6,programs:['3','14']},winnerOdds:'5.05',win:12.10,place:[5.80,3.22],exactaBase:1,exactaPay:19.34,expected1:19.34,expected2:38.68,expected5:96.70,tri:73.10,super:76.12},
 {track:'Kentucky Downs',date:'2026-09-06',heading:'September 6, 2026',race:12,distance:'6.5F',distanceWords:'Six And One Half Furlongs On The Turf',
  source:'IMG_0466.png',runners:[[7,'Without Hesitation'],[12,'Majorbrowniepoints'],[3,'Meleys'],[10,'Toco Dancer'],[1,'Glassing'],[9,'Hollywood Starlet'],[5,"Erica's Beach"],[15,'Bit Tipsy'],[2,"Shepherd's Grace"],[13,'Sheza Go Getter'],[8,'Chasing Highs']],
  tie:{place:5,programs:['1','9']},winnerOdds:'2.75',win:7.50,place:[4.56,6.80],exactaBase:5,exactaPay:131.35,expected1:26.27,expected2:52.54,expected5:131.35,tri:235.36,super:241.05,
  highFive:[{base:.5,pair:'7-12-3-10-1',pay:2782.29},{base:.5,pair:'7-12-3-10-9',pay:1517.79}]},
 {track:'Aqueduct',date:'2026-04-16',heading:'April 16, 2026',race:7,distance:'6F',distanceWords:'Six Furlongs On The Outer Turf',
  source:'IMG_0465.webp',runners:[[5,'Highway Harmony'],[1,'One Last Knock'],[6,'Long Legged Queen'],[10,"Olivia's Grace"],[3,'Tenacious Child'],[2,'Redwineandwhiskey'],[9,'Sugartown Sweetie'],[4,'Fifi La Fume'],[8,'Greyjoy'],[7,'Trading Trouble']],
  dq:{program:'6',from:3,to:5},winnerOdds:'2.38',win:6.76,place:[4.32,3.98],exactaBase:1,exactaPay:13.28,expected1:13.28,expected2:26.56,expected5:66.40,tri:37.73,super:93.81},
];
const cents=n=>Math.round(n*100)/100;
function expectedOrder(c){
 const order=c.runners.map(([n])=>String(n));
 if(c.dq)order.splice(c.dq.to-1,0,order.splice(c.dq.from-1,1)[0]);
 return order;
}
function positionedChart(c){
 let y=780;const items=[];
 const row=cells=>{for(const [x,str,width=String(str).length*4] of cells)items.push({str:String(str),transform:[1,0,0,1,x,y],width});y-=12;};
 const numberName=n=>c.runners.find(([p])=>String(p)===n)[1];
 row([[10,c.track+' - '+c.heading+' - Race '+c.race]]);
 row([[10,'Distance: '+c.distanceWords]]);
 row([[10,'Last Raced'],[74,'Pgm Horse Name (Jockey)'],[249,'Wgt M/E'],[430,'Fin'],[468,'Odds'],[494,'Comments']]);
 c.runners.forEach(([n,name],i)=>{const pos=c.tie&&i===c.tie.place?c.tie.place:i+1;row([[80,n],[96,(c.dq?.program===String(n)?'DQ-':'')+name+' (Fixture, Jockey)'],[249,'123'],[430,pos],[475,i===0?c.winnerOdds:'10.00'],[494,'ran']]);});
 row([[10,'Fractional Times: 22.00']]);
 if(c.tie){row([[10,'Dead Heats: '+c.tie.place+'th place - # '+c.tie.programs[0]+' '+numberName(c.tie.programs[0])]]);row([[10,c.tie.place+'th place - # '+c.tie.programs[1]+' '+numberName(c.tie.programs[1])]]);}
 if(c.dq)row([[10,'Disqualification(s): # '+c.dq.program+' '+numberName(c.dq.program)+' from '+c.dq.from+' to '+c.dq.to]]);
 row([[10,'Total WPS Pool: 10000']]);
 row([[8,'Pgm Horse'],[134,'Win',15],[162,'Place',21],[195,'Show',21],[228,'Wager Type'],[308,'Winning Numbers'],[411,'Payoff',24],[469,'Pool']]);
 const order=expectedOrder(c);
 row([[15,order[0]],[30,numberName(order[0])],[135,c.win.toFixed(2)],[169,c.place[0].toFixed(2)],[228,'$'+c.exactaBase.toFixed(2)+' Exacta'],[308,order.slice(0,2).join('-')],[418,c.exactaPay.toFixed(2),17]]);
 row([[15,order[1]],[30,numberName(order[1])],[169,c.place[1].toFixed(2)],[228,'$0.50 Trifecta'],[308,order.slice(0,3).join('-')],[418,c.tri.toFixed(2),17]]);
 row([[15,order[2]],[30,numberName(order[2])],[228,'$0.10 Superfecta'],[308,order.slice(0,4).join('-')],[418,c.super.toFixed(2),17]]);
 for(const h of c.highFive||[])row([[228,'$0.50 Super High Five'],[308,h.pair],[418,h.pay.toFixed(2),17]]);
 row([[10,'Past Performance Running Line Preview']]);
 // Added only to exercise the parser's footer guard; screenshot isn't a PDF.
 row([[10,'Copyright 2026 Equibase Company LLC. All Rights Reserved.']]);
 return [{pageNumber:1,items}];
}
function fixture(c){
 const parsed=parseEquibaseResults(positionedChart(c),{sourceRef:'REGRESSION ONLY: '+c.source});
 assert.deepEqual(parsed.pending,[]);
 const order=expectedOrder(c);
 const field=c.runners.map(([n,name])=>({n:String(n),name}));
 const model={id:'testModel',label:'Fixture not a selection',model_id:'TEST-v1',available:true,decision:'RATEABLE',rankings:order.map((n,i)=>({...field.find(h=>h.n===n),rank:i+1}))};
 const race={race:{track:c.track,date:c.date,number:c.race,surface:'Turf',distance:c.distance},field,models:[model],fts_research:null,cancelled:false};
 const snapshot={schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track:c.track,date:c.date,capturedAt:'2026-12-25T12:00:00Z',sources:[],races:[race]};
 const matched=matchEquibaseResults(snapshot,parsed,'WIN_PLACE_EXACTA');
 assert.deepEqual(matched.pending,[]);
 return {race,model,official:matched.officials[c.race],snapshot,order};
}
for(const c of cases){
 const id=c.track+' '+c.date+' R'+c.race;
 test(id+': chart parsing, identity and official finish',()=>{
  const {race,official,order}=fixture(c);
  assert.deepEqual(verifyOfficial(race,official),order);
  assert.equal(official.exactaPay,c.exactaPay);assert.equal(official.exactaBase,c.exactaBase);
  assert.equal(official.win2,c.win);assert.deepEqual(official.place2,{[order[0]]:c.place[0],[order[1]]:c.place[1]});
  if(c.tie){assert.deepEqual(official.finishTies,[c.tie]);for(const n of c.tie.programs)assert.equal(official.officialPositions[n],c.tie.place);}
  if(c.dq)assert.equal(official.finish[c.dq.to-1],c.dq.program);
 });
 test(id+': classic, paper, custom and archive settlement with correct denomination',()=>{
  const {race,model,official,snapshot}=fixture(c);
  const result=evaluateHistoricalRace(race,official,'WIN_PLACE_EXACTA')[0];
  assert.equal(result.stake,6);assert.equal(result.returned,cents(c.win+c.place[0]+c.expected1));
  assert.equal(result.exactaHit,true);
  assert.equal(settlePaperResult({model,field:race.field,official,race:race.race}).returned,cents(c.win+c.expected1));
  for(const [stake,expected] of [[1,c.expected1],[2,c.expected2],[5,c.expected5]]){
   const win=settleCustomWagers(race,official,model,{exacta:stake,tickets:[[1,2],[2,1]]});
   assert.equal(win.stake,stake*2);assert.equal(win.returned,expected);
  }
  const record={snapshot,officials:{[c.race]:official}};
  const restored=restoreEvidence([],JSON.parse(JSON.stringify(exportEvidence([record,record]))));
  assert.equal(restored.records.length,1);
  const s=settleEvidence(restored.records,[record],'WIN_PLACE_EXACTA');
  assert.equal(s.rows.length,1);assert.equal(s.rows[0].returned,result.returned);
  assert.equal(restored.records[0].officials[c.race].exactaBase,c.exactaBase);
  const conflict={snapshot,officials:{[c.race]:{...official,exactaPay:c.exactaPay+1}}};
  const bad=settleEvidence([record],[conflict]);
  assert.equal(bad.rows.length,0);assert.ok(bad.conflicts.some(x=>x.type==='OFFICIAL_RESULT'));
 });
 test(id+': losing tickets and PASS produce no false wins or wagers',()=>{
  const {race,model,official}=fixture(c);
  const loss=settleCustomWagers(race,official,model,{exacta:1,tickets:[[2,1]]});
  assert.equal(loss.returned,0);assert.equal(loss.stake,1);
  const pass={...model,decision:'PASS'};
  assert.equal(evaluateHistoricalRace({...race,models:[pass]},official)[0].stake,0);
  assert.equal(settleCustomWagers(race,official,pass,{win:2}).stake,0);
 });
}
test('KD 9/6 R12 active FTS exclusion remains untouched',()=>{
 const {race,model,official}=fixture(cases[1]);
 const fts={...race,fts_research:{glassing:{},tocodancer:{},ericasbeach:{},chasinghighs:{}}};
 assert.equal(evaluateHistoricalRace(fts,official)[0].stake,0);
 assert.equal(settleCustomWagers(fts,official,model,{win:2}).stake,0);
});
