import test from 'node:test';
import assert from 'node:assert/strict';
import {HISTORICAL_SCHEMA} from './historical-results.js';
import {attachKey3Evidence} from './ca2-key3-history.js';
import {evaluateKey3Archive} from './ca2-key3-archive.js';
const field=['1','2','3','4'].map(n=>({n,name:'Horse '+n}));
const race={track:'Aqueduct',date:'2026-12-17',number:1,surface:'Synth',distance:'8 F'};
const base={race,field,models:[],fts_research:{}};
const bris={track:race.track,date:race.date,race:1,surface:race.surface,dist:race.distance,activeField:field};
const ranked={decision:'RATEABLE',order:['1','2','3','4']};
const official={verified:true,sourceRef:'synthetic chart',track:race.track,date:race.date,race:1,surface:race.surface,distance:race.distance,field,finish:['1','3','2','4'],exactaPay:25,exactaBase:1};
const card=(order=ranked.order,o=official)=>({snapshot:{schema:HISTORICAL_SCHEMA,kind:'RETROSPECTIVE',track:race.track,date:race.date,capturedAt:'2026-12-17T20:00:00Z',sources:[],races:[attachKey3Evidence(base,bris,{...ranked,order})]},officials:{1:o}});
test('archive deduplicates exact copies without mutating inputs',()=>{
 const c=card(),before=JSON.stringify(c);
 const x=evaluateKey3Archive([c,c]);
 assert.equal(x.summary.races,1);assert.equal(x.summary.stake,6);assert.equal(x.summary.returned,50);assert.equal(JSON.stringify(c),before);
});
test('archive quarantines conflicting CA-2 rankings',()=>{
 const x=evaluateKey3Archive([card(),card(['2','1','3','4'])]);
 assert.equal(x.summary.races,0);assert.equal(x.pending.length,1);
});
test('archive quarantines conflicting official payouts',()=>{
 const x=evaluateKey3Archive([card(),card(ranked.order,{...official,exactaPay:30})]);
 assert.equal(x.summary.races,0);assert.equal(x.pending.length,1);
});
