import test from 'node:test';import assert from 'node:assert/strict';
import {buildPicksSheet,paperWagers,picksPdf,createPicksPreview,printableRace} from './print-picks.js';
import {buildRaceDashboard} from './race-day-dashboard.js';
const horse=n=>({n:String(n),name:'Horse '+n,ml:n+'/1',odds:'—',entry_status:'REGULAR'});
const race=()=>({track:'Belmont Park',date:'2026-10-28',race:1,dist:'6 Furlongs',surface:'Dirt',distance_furlongs:6,horses:[1,2,3,4].map(horse)});
const card=()=>({id:'example',track:'Belmont Park',date:'2026-10-28',source_format:'BRISNET_PREMIUM_PLUS',races:{1:race()}});
const ranked=(id,r)=>({model_id:'fixed-'+id,decision:'PASS',rankings:r.horses.filter(h=>h.odds!=='SCR')});
test('print uses matching providers and hides missing DRF without substituting Brisnet',()=>{
 const c=card(),before=structuredClone(c);const s=buildPicksSheet({cards:{BRISNET:c},card:c},ranked);
 assert.deepEqual(c,before);assert.equal(s.bettingEnabled,false);
 assert.deepEqual(s.races[0].columns.map(x=>x.label),['Prime Power','CA-2','Combined (Validation Needed)','Brisnet-RR','Brisnet Contender','M/L']);
 assert.deepEqual(s.races[0].columns.find(c=>c.id==='brisResearch').picks,['1','2','3','4']);assert.equal(s.races[0].columns.some(c=>c.id==='drfV44c'),false);
});
test('fresh sheet reflects current scratch and removes it from wagers without mutating source',()=>{
 const c=card(),current=race();current.horses[0].odds='SCR';
 const s=buildPicksSheet({cards:{BRISNET:c},card:c,currentRace:current},ranked);
 assert.deepEqual(s.races[0].scratches,['1']);assert.deepEqual(s.races[0].columns.find(c=>c.id==='brisResearch').picks,['2','3','4']);
 assert.deepEqual(paperWagers(s.races[0].columns.find(c=>c.id==='brisResearch').picks),{win:'2',exacta:'2-3, 3-2',trifecta:'2-3-4 box'});assert.equal(c.races[1].horses[0].odds,'—');
});
test('unconfirmed AEs and mismatched dates do not become printed selections',()=>{
 const c=card();c.races[1].horses[3].entry_status='AE';c.races[1].horses[3].included_in_frozen_field=false;
 const drf={...structuredClone(c),source_format:'DRF',date:'2026-10-25'};
 const s=buildPicksSheet({cards:{BRISNET:c,DRF:drf},card:c},(id,r)=>({...ranked(id,r),rankings:r.horses.filter(h=>h.entry_status==='REGULAR')}));
 assert.deepEqual(s.races[0].conditional,['4']);assert.equal(s.races[0].columns.some(c=>c.id==='drfV44c'),false);
 assert.deepEqual(s.races[0].columns.find(c=>c.id==='brisResearch').picks,['1','2','3']);
});
test('DRF print visibility requires a genuine matching PP per race; stale or sample cards never appear',()=>{
 const c=card();c.races[2]={...race(),race:2};
 const real={...card(),id:'uploaded-drf',source_format:'DRF'};
 const shows=s=>s.races.map(r=>r.columns.some(x=>x.id==='drfV44c'));
 const sheet=drf=>buildPicksSheet({cards:{BRISNET:c,DRF:drf},card:c},ranked);
 assert.deepEqual(shows(sheet(real)),[true,false]);
 for(const stale of [{...real,date:'2026-10-27'},{...real,track:'Aqueduct'},{...real,id:'v4.4c:sample:belmont-park:2026-10-03'}, {...real,source_format:'BRISNET_PREMIUM_PLUS'}, {...real,races:{1:{...race(),race:2}}}]){
  const s=sheet(stale);assert.deepEqual(shows(s),[false,false]);
  assert.doesNotMatch(new TextDecoder().decode(picksPdf(s)),/\(DRF\) Tj/);
 }
 assert.match(new TextDecoder().decode(picksPdf(sheet(real))),/\(DRF\) Tj/);
});
test('partial field paper combinations remain unavailable rather than padded',()=>{
 assert.equal(paperWagers(['2']).exacta,'Unavailable');assert.equal(paperWagers(['2','3']).trifecta,'Unavailable');
});
test('PDF is self contained, keeps notes escaped and keeps complete races on readable pages',()=>{
 const c=card(),s=buildPicksSheet({cards:{BRISNET:c},card:c,notes:{1:'Test (note) \\ end'}},ranked);s.races.push({...s.races[0],race:2},{...s.races[0],race:3});
 const pdf=new TextDecoder().decode(picksPdf(s));assert.match(pdf,/^%PDF-1.4/);assert.match(pdf,/\/Count [1-9]\d*/);assert.match(pdf,/Race Day Handicapper/);assert.match(pdf,/%%EOF/);assert.ok(!pdf.includes('javascript:'));assert.ok(pdf.includes('Test \\(note\\) \\\\ end'));
});
test('blocked popup produces actionable message and refresh never opens unsolicited windows',()=>{
 let calls=0;const p=createPicksPreview({getSheet:()=>({races:[]}),open:()=>{calls++;return null}});assert.equal(p.refresh(),false);assert.equal(calls,0);assert.throws(()=>p.show(),/Allow pop-ups/);assert.equal(calls,1);
});
test('unnumbered DRF prints full horse names and name-based paper selections',()=>{
 const c={...card(),source_format:'DRF'};c.races[1].horses.forEach(h=>h.n='');
 const s=buildPicksSheet({cards:{DRF:c},card:c},ranked),col=s.races[0].columns.find(x=>x.id==='morningLine');
 assert.equal(col.nameOnly,true);assert.deepEqual(col.picks,['Horse 1','Horse 2','Horse 3','Horse 4']);assert.ok(s.races[0].columns.some(x=>x.id==='drfV44c'));
 const pdf=new TextDecoder().decode(picksPdf(s));assert.doesNotMatch(pdf,/Name-only selections require verified program numbers/);assert.match(pdf,/Horse 1/);
});

test('print uses priced matching Brisnet when newest DRF has no morning lines',()=>{
 const bris=card();bris.imported_at='2026-11-01T11:00:00Z';
 const drf={...structuredClone(bris),id:'early-drf',source_format:'DRF',imported_at:'2026-11-01T12:00:00Z'};drf.races[1].horses.forEach(h=>{h.n='';h.ml='—';});
 const before=structuredClone(drf),s=buildPicksSheet({cards:{BRISNET:bris,DRF:drf},card:drf},ranked);
 assert.equal(s.races[0].columns.find(c=>c.id==='morningLine').provider,'BRISNET');assert.deepEqual(s.races[0].columns.find(c=>c.id==='morningLine').picks,['1','2','3','4']);assert.deepEqual(drf,before);
});

test('print grid includes all ranks, Prime Power, horizontal FTS evidence, support and separate wager PASS',()=>{
 const c=card();c.races[1].horses.push(horse(5));c.races[1].horses[4].life_starts=0;c.races[1].horses[4].source_context={workouts:[]};
 c.races[1].horses.forEach((h,i)=>h.ratings={provider:'BRISNET',prime_power:100+i,prime_power_display:(100+i).toFixed(1)+' ('+(5-i)+'th)'});
 const s=buildPicksSheet({cards:{BRISNET:c},card:c},ranked),r=s.races[0];
 assert.equal(r.columns[0].rankings[0].n,'5');assert.equal(r.fts[0].name,'Horse 5');
 assert.equal(r.rows.length,5);assert.equal(r.columns.find(c=>c.id==='brisResearch').rankings.length,5);assert.ok(r.rows.some(h=>h.ranks.brisResearch===5));
 s.races=Array.from({length:12},(_,i)=>({...r,race:i+1}));const pdf=new TextDecoder().decode(picksPdf(s));
 assert.match(pdf,/\/Count [1-9]\d*/);assert.match(pdf,/RACE 12/);assert.match(pdf,/FTS #5 Horse 5:/);assert.match(pdf,/Horse 5/);assert.match(pdf,/WORK -/);assert.match(pdf,/Notes:/);
 assert.match(pdf,/Combined model support:/);assert.match(pdf,/Combined wagers: PASS/);assert.doesNotMatch(pdf,/PP60-D15:/);assert.doesNotMatch(pdf,/Finish Order|Tri box/);
});

test('notes retain their label and open space without a ruled line',()=>{const c=card(),sheet=buildPicksSheet({cards:{BRISNET:c},card:c},ranked);const pdf=new TextDecoder().decode(picksPdf(sheet));assert.match(pdf,/Notes:/);assert.doesNotMatch(pdf,/32 -?\d+(?:\.\d+)? m 552 -?\d+(?:\.\d+)? l S/);});

test('print matches Combo and fallback row order, keeps every rank and renders individual hypothetical tickets',()=>{
 const a=race();a.horses.push(horse(5),horse(6));a.horses.forEach((h,i)=>{h.life_starts=5;h.ratings={provider:'BRISNET',prime_power:110-i,prime_power_display:(110-i)+' ('+(i+1)+')'};});
 const d=buildRaceDashboard({anchor:a,sources:{BRISNET:{race:a}},morningLineProvider:'BRISNET'},(id,r)=>({...ranked(id,r),decision:'RATEABLE'}));
 const ca2={decision:'RATEABLE',order:['6','5','4','3','2','1']},combo={decision:'VALIDATION_NEEDED',segment:'Dirt sprint',rule:{winner:'RR',companions:'PP'},order:['1','4','3','2','6','5']};
 const before=structuredClone(d),r=printableRace(d,a,'',{ca2,combined:combo,drfLoaded:false});
 assert.deepEqual(r.rows.map(h=>h.n),combo.order);assert.equal(r.orderFallbackReason,'');assert.equal(r.rows[5].displayRank,6);assert.equal(r.rows[5].ranks.combinedValidation,6);assert.deepEqual(r.comboWagers.options.map(o=>o.total),[2,2,4,6]);assert.equal(r.pp60Plan,undefined);
 const pdf=new TextDecoder().decode(picksPdf({track:a.track,date:a.date,generatedAt:'2026-12-23T14:00:00Z',races:[r]}));assert.ok(pdf.includes('Exacta #1 ) Tj /F3 8 Tf (\\256) Tj /F1 8 Tf ( #4'));assert.ok(pdf.includes('Exacta #1 ) Tj /F3 8 Tf (\\256) Tj /F1 8 Tf ( #2'));assert.match(pdf,/\/BaseFont \/Symbol/);assert.doesNotMatch(pdf,/Exacta 1 > 4/);
 assert.ok(pdf.includes('Combined model support: Dirt sprint'));assert.ok(pdf.includes('Win | rank 1: Win #1'));assert.doesNotMatch(pdf,/PP60-D15/);assert.ok(!pdf.includes('DRF V4.4c'));assert.deepEqual(d,before);
 const pass={decision:'PASS',order:[],reason:'Unverified calls'};
 assert.deepEqual(printableRace(d,a,'',{ca2,combined:pass}).rows.map(h=>h.n),ca2.order);
 assert.equal(printableRace(d,a,'',{ca2,combined:pass}).comboWagers.options.length,0);
 const fallback=printableRace(d,a,'',{ca2:pass,combined:pass});
 assert.deepEqual(fallback.rows.map(h=>h.n),['1','2','3','4','5','6']);
 assert.equal(fallback.orderFallbackReason,'Combined: PASS — Unverified calls · CA-2: PASS — Unverified calls');
 assert.match(new TextDecoder().decode(picksPdf({track:a.track,date:a.date,generatedAt:'2026-12-23T14:00:00Z',races:[fallback]})),/Order fallback: Combined: PASS - Unverified calls/);
});
