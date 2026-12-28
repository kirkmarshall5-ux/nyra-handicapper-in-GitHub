import test from 'node:test';
import assert from 'node:assert/strict';
import {routeValidation} from './combined-validation.mjs';
import {combinedWagerPlan,combinedSupport,dashboardHtml,buildRaceDashboard,combinedWagerOptions,combinedWagerHistory,combinedWagersHtml,pp60D15Plan} from './race-day-dashboard.js';
const field=['1','2','3','4','5','6'];
const picks={RR:['5','3','2','1','6','4'],PP:['4','1','2','3','5','6'],calendar90:['2','4','1','6','3','5']};
const route=(surface='Dirt',distance=6)=>routeValidation({surface,distance,field,existingGate:'RATEABLE',picks});
test('combined wager uses actual horse programs, one coverage option, and $2 base',()=>{
 const z=route();assert.equal(z.order[0],'5');
 for(const coverage of [1,2,3]){
  const p=combinedWagerPlan(z,field,coverage);
  assert.equal(p.total,2+2*coverage);
  assert.deepEqual(p.tickets,[{label:'Win #5',amount:2},...z.order.slice(1,coverage+1).map(n=>({label:'Exacta 5 → '+n,amount:2}))]);
 }
 assert.equal(combinedWagerPlan({...z,decision:'PASS',reason:'Current PASS'},field).total,0);
 assert.equal(combinedWagerPlan(z,field.slice(1)).total,0);
 assert.equal(combinedWagerPlan(z,field,4).total,0);
 assert.equal(combinedWagerPlan({...z,order:['1A',...field.slice(1)]},['1A',...field.slice(1)]).total,0);
});
test('model support describes roles, not standalone historical leader',()=>{
 const d={field:field.map(n=>({n,name:'Horse '+n})),models:[{id:'brisResearch',available:true,decision:'RATEABLE',rankings:picks.RR.map(n=>({n}))},{id:'brisContender',available:true,decision:'RATEABLE',rankings:['2','1','3','4','5','6'].map(n=>({n}))}],prime_power_numeric:{}};
 assert.equal(combinedSupport(route(),d).winner,'Brisnet RR');
 assert.equal(combinedSupport(route(),d).companion,'Prime Power');
 const s=combinedSupport(route('Dirt',8),d,{decision:'RATEABLE',order:picks.calendar90});
 assert.equal(s.winner,'Chronological CA-2 (90-day)');
 assert.equal(s.companion,'Brisnet RR (within CA-2 top four)');
 assert.deepEqual(s.confirms,['Standalone CA-2','Brisnet Contender']);
 assert.equal(combinedSupport({decision:'PASS'},d),null);
});
test('compact Race Day hides PP60 from Race Day and hides original CA-2 wagering panel',()=>{
 const race={track:'Belmont Park',date:'2026-12-20',race:1,surface:'Dirt',distance_furlongs:6,horses:field.map(n=>({n,name:'Horse '+n,life_starts:4,ml:'3/1',ratings:{prime_power:100+Number(n)}}))};
 const d=buildRaceDashboard({anchor:race,sources:{BRISNET:{race}},morningLineProvider:'BRISNET'},(id,r)=>({decision:'RATEABLE',model_id:'fixture',rankings:r.horses}));
 const html=dashboardHtml(d,'brisResearch',{compact:true,brisnet:true,drf:false,brisRace:race,ca2:{decision:'RATEABLE',model_id:'CA2-v1.0',order:field}});
 assert.match(html,/aria-label="Combined wagering strategy"/);
 assert.match(html,/aria-label="Combined model support"/);
 assert.doesNotMatch(html,/<section class="note" aria-label="PP60-D15 wagering strategy"/);
 assert.doesNotMatch(html,/secondary-wager/);
 assert.match(html,/data-model-id="ca2" class="ranking-source"><b>CA-2<\/b>[\s\S]*?data-model-id="combinedValidation" class="model-combined-summary"><b>Combined \(Validation Needed\)/);
 assert.match(html,/<th scope="col" class="ranking-source-column">CA-2<\/th><th scope="col">Combined<br>Validation Needed<\/th><th scope="col">Brisnet-RR<\/th>/);
 assert.doesNotMatch(html,/model-rr/);
 assert.doesNotMatch(html,/aria-label="CA-2 Key 3 wagering strategy"/);
 assert.doesNotMatch(html,/data-combined-coverage/); // PASS: no ticket selector
 assert.doesNotMatch(dashboardHtml(d,'brisResearch',{compact:true,brisnet:false,drf:true}),/aria-label="Combined wagering strategy"/);
});
test('compact dashboard displays current models and hides DRF when not loaded',()=>{
 const race={track:'Belmont Park',date:'2026-12-20',race:1,surface:'Dirt',distance_furlongs:6,horses:field.map(n=>({n,name:'Horse '+n,life_starts:4,ml:'3/1',ratings:{prime_power:100+Number(n)}}))};
 for(const provider of ['DRF','BRISNET']){
  const d=buildRaceDashboard({anchor:race,sources:{[provider]:{race}},morningLineProvider:provider},(id,r)=>({decision:'RATEABLE',model_id:'fixture',rankings:r.horses}));
  const html=dashboardHtml(d,'brisResearch',{compact:true,brisnet:provider==='BRISNET',drf:provider==='DRF',brisRace:provider==='BRISNET'?race:null});
  for(const name of ['CA-2','Combined (Validation Needed)','Brisnet-RR','Brisnet Contender','Prime Power','Morning Line'])assert.ok(html.includes(name),provider+': '+name);
  const header=html.match(/<thead>(.*?)<\/thead>/s)[1];assert.equal((header.match(/<th /g)||[]).length,provider==='DRF'?9:8);
  assert.match(header,/CA-2<\/th><th scope="col">Combined/);
  if(provider==='DRF'){assert.match(html,/Matching Brisnet PP required/);assert.match(html,/<td class="shared-order-rank">—<\/td>/);assert.match(html,/DRF V4\.4c/);}
  else assert.doesNotMatch(html,/DRF V4\.4c/);
  assert.doesNotMatch(html,/aria-label="PP60-D15 wagering strategy"/);
 }
});

const result={decision:'VALIDATION_NEEDED',order:['9','2','1','7'],segment:'Dirt route',rule:{winner:'calendar90',companions:'RR within four'}};
const optionField=result.order.map(n=>({n,name:'Horse '+n}));
const dashboard={race:{track:'Oaklawn Park'},field:optionField,models:[]};
test('both choices cost $8; existing control remains unchanged',()=>{
 const p=combinedWagerOptions(result,result.order);
 assert.equal(p.options.length,2);
 assert.deepEqual(p.options[0].tickets,[{label:'Win #9',amount:2},{label:'Exacta 9 → 2',amount:3},{label:'Exacta 9 → 1',amount:3}]);
 const {name,description,...old}=p.options[1];assert.deepEqual(old,combinedWagerPlan(result,result.order,3));
 assert(p.options.every(x=>x.total===8&&x.tickets.reduce((n,t)=>n+t.amount,0)===8));
});
test('fail closed for PASS, incomplete field and coupled programs',()=>{
 for(const [r,a] of [[{decision:'PASS',reason:'Insufficient evidence'},result.order],[result,['9','2','1']],[{...result,order:['9','2','1','7A']},['9','2','1','7A']]])assert.equal(combinedWagerOptions(r,a).decision,'PASS');
 const html=combinedWagersHtml({decision:'PASS',reason:'Insufficient evidence'},dashboard,null);assert.match(html,/PASS — Insufficient evidence/);assert.doesNotMatch(html,/Historical ROI|Total wager/);
});
test('dated scope and small-sample benchmark, Woodbine kept separate',()=>{
 assert.deepEqual(combinedWagerHistory('Oaklawn Park'),{scope:'U.S. common cohort benchmark',races:297,roi2:103.9,roi3:68.9,smallSample:true,trackRaces:10});
 assert.equal(combinedWagerHistory('Woodbine').roi2,-34.7);assert.equal(combinedWagerHistory('Woodbine').roi3,43.3);
 assert.equal(combinedWagerHistory('Belmont Park').scope,'Belmont Park');
});
test('render both cards and clearly labeled research benchmark',()=>{
 const html=combinedWagersHtml(result,dashboard,null);
 for(const s of ['Combined 2','Combined 3','Exacta 9 → 2','Exacta 9 → 7','$3.00','$8.00','+103.9%','+68.9%','297 eligible races','10 races (small sample)','Select one structure, not both'])assert(html.includes(s),s);
 assert.equal(typeof pp60D15Plan,'function');
});

